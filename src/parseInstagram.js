import { BlobReader, TextWriter, ZipReader } from '@zip.js/zip.js';

export const CONNECTION_TYPES = [
  'Friend', 'Close friend', 'Fan', 'Celebrity', 'Crush', 'Ghosted', 'Bethak'
];

const EMPTY_STATS = () => ({
  out: 0, in: 0, likes: 0, likedComments: 0, comments: 0,
  storyViews: 0, storyLikes: 0, saves: 0, polls: 0
});

const normalize = value => String(value ?? '').trim().replace(/^@/, '').toLowerCase();
const lastPathPart = path => path.split('/').filter(Boolean).at(-1) || '';
const withoutAccountId = value => value.replace(/_\d{8,}$/, '');

function getLabelValue(items, label) {
  if (!Array.isArray(items)) return '';
  return items.find(item => item?.label === label)?.value ?? '';
}

function listHandles(data, labelMode = false) {
  if (!data) return [];
  const entries = Array.isArray(data) ? data : data.relationships_following || [];
  return entries.map(item => {
    if (labelMode) return normalize(getLabelValue(item?.label_values, 'Username'));
    return normalize(item?.title || item?.string_list_data?.[0]?.value || '');
  }).filter(Boolean);
}

function collectNestedUsernames(value, found = []) {
  if (!value || typeof value !== 'object') return found;
  if (Array.isArray(value)) {
    value.forEach(child => collectNestedUsernames(child, found));
    return found;
  }
  if (value.label === 'Username' && value.value) found.push(normalize(value.value));
  if (Array.isArray(value.label_values)) collectNestedUsernames(value.label_values, found);
  if (Array.isArray(value.dict)) collectNestedUsernames(value.dict, found);
  return found;
}

function activityOwner(item, key = '') {
  if (key === 'likedComments' && item?.title) return normalize(item.title);
  const nested = collectNestedUsernames(item);
  if (nested.length) return nested[0];
  const direct = item?.string_map_data?.['Media Owner']?.value
    || item?.string_map_data?.Owner?.value
    || '';
  return normalize(direct);
}

function makeStats(map, handle) {
  const key = normalize(handle);
  if (!key) return null;
  if (!map.has(key)) map.set(key, EMPTY_STATS());
  return map.get(key);
}

function getFolderIdentity(path) {
  const parts = path.split('/').filter(Boolean);
  const fileIndex = parts.findIndex(part => /^message_\d+\.json$/i.test(part));
  const folder = fileIndex > 0 ? parts[fileIndex - 1] : '';
  return withoutAccountId(folder);
}

// Instagram exports store UTF-8 text as one character per byte (emoji and Urdu
// names come out garbled). Passed to JSON.parse as the reviver to undo that.
export function repairText(_key, value) {
  // Only touch strings that look like UTF-8 bytes read one by one.
  if (typeof value !== 'string' || /[^\u0000-\u00ff]/.test(value)) return value;
  try {
    const bytes = Uint8Array.from(value, char => char.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return value; // genuine accented text, leave it alone
  }
}

/**
 * Parse an Instagram data-export ZIP entirely in the browser.
 * Only relevant JSON entries are decompressed; media files are skipped.
 */
export async function parseInstagramArchive(file, onProgress = () => {}) {
  if (!file) throw new Error('Choose an Instagram ZIP archive first.');
  if (!file.name.toLowerCase().endsWith('.zip')) throw new Error('Please choose the original .zip export.');

  const zipReader = new ZipReader(new BlobReader(file));
  try {
    onProgress({ percent: 3, message: 'Opening the ZIP archive…', log: 'Opening the ZIP archive in this browser.' });
    const entries = (await zipReader.getEntries()).filter(entry => !entry.directory);
    const reportedArchiveSize = entries.reduce((sum, entry) => sum + (Number(entry.uncompressedSize) || 0), 0);
    if (reportedArchiveSize > 2 * 1024 ** 3) {
      throw new Error('This archive reports more than 2 GB of uncompressed data. Choose your Instagram export ZIP, not a different archive.');
    }
    const jsonEntries = entries.filter(entry => entry.filename.toLowerCase().endsWith('.json'));
    onProgress({
      percent: 5,
      message: `Found ${entries.length.toLocaleString()} archive entries…`,
      log: `Archive opened: ${entries.length.toLocaleString()} files found; ${jsonEntries.length.toLocaleString()} JSON files will be considered. Media files will be skipped.`
    });
    if (!jsonEntries.length) throw new Error('This ZIP does not contain any JSON export files.');

    const readJson = async entry => {
      if (!entry) return null;
      try {
        const content = await entry.getData(new TextWriter());
        return JSON.parse(content, repairText);
      } catch {
        return null;
      }
    };
    const findOne = predicate => jsonEntries.find(entry => predicate(entry.filename.toLowerCase()));
    const findMany = predicate => jsonEntries.filter(entry => predicate(entry.filename.toLowerCase()));

    const followersFiles = findMany(path => /(?:^|\/)connections\/followers_and_following\/followers(?:_\d+)?\.json$/.test(path));
    const followingFile = findOne(path => /(?:^|\/)connections\/followers_and_following\/following\.json$/.test(path));
    const closeFriendsFile = findOne(path => /(?:^|\/)connections\/followers_and_following\/close_friends\.json$/.test(path));
    const pendingFile = findOne(path => /(?:^|\/)connections\/followers_and_following\/pending_follow_requests\.json$/.test(path));
    const incomingPendingFile = findOne(path => /(?:^|\/)connections\/followers_and_following\/follow_requests_you['"]?ve_received\.json$/.test(path));
    const profileFile = findOne(path => /\/personal_information\/personal_information\.json$/.test(path));

    const messagesFiles = findMany(path =>
      /(?:^|\/)your_instagram_activity\/messages\/(inbox|message_requests)\//.test(path)
      && /\/message_\d+\.json$/.test(path)
    );

    const activityFiles = [
      { key: 'likes', match: path => /(?:^|\/)your_instagram_activity\/likes\/liked_posts(?:_\d+)?\.json$/.test(path) },
      { key: 'likedComments', match: path => /(?:^|\/)your_instagram_activity\/likes\/liked_comments(?:_\d+)?\.json$/.test(path) },
      { key: 'comments', match: path => /(?:^|\/)your_instagram_activity\/comments\/post_comments(?:_\d+)?\.json$/.test(path) },
      { key: 'storyViews', match: path => /(?:^|\/)your_instagram_activity\/story_interactions\/stories_viewed(?:_\d+)?\.json$/.test(path) },
      { key: 'storyLikes', match: path => /(?:^|\/)your_instagram_activity\/story_interactions\/story_likes(?:_\d+)?\.json$/.test(path) },
      { key: 'polls', match: path => /(?:^|\/)your_instagram_activity\/story_interactions\/polls(?:_\d+)?\.json$/.test(path) },
      { key: 'saves', match: path => /(?:^|\/)your_instagram_activity\/saved\/saved_posts(?:_\d+)?\.json$/.test(path) }
    ];

    const tasks = [
      ...followersFiles,
      followingFile,
      closeFriendsFile,
      pendingFile,
      incomingPendingFile,
      profileFile,
      ...messagesFiles,
      ...activityFiles.flatMap(task => findMany(task.match))
    ].filter(Boolean);
    const uniqueTasks = [...new Set(tasks)];
    const selectedJsonSize = uniqueTasks.reduce((sum, entry) => sum + (Number(entry.uncompressedSize) || 0), 0);
    if (uniqueTasks.some(entry => (Number(entry.uncompressedSize) || 0) > 128 * 1024 ** 2) || selectedJsonSize > 512 * 1024 ** 2) {
      throw new Error('The selected JSON data is unusually large to safely process in this browser.');
    }
    const total = Math.max(uniqueTasks.length, 1);
    onProgress({
      percent: 6,
      message: `Preparing ${total} relevant JSON files…`,
      log: `Selected ${total} relevant JSON files (${(selectedJsonSize / 1024 / 1024).toFixed(1)} MB uncompressed) for analysis.`
    });
    const parsed = new Map();

    for (let index = 0; index < uniqueTasks.length; index += 1) {
      const entry = uniqueTasks[index];
      parsed.set(entry.filename, await readJson(entry));
      const percent = 7 + Math.round(((index + 1) / total) * 81);
      const shouldLogFile = index === 0 || index === total - 1 || (index + 1) % 10 === 0;
      onProgress({
        percent,
        message: `Reading archive data… ${index + 1} of ${total} files`,
        log: shouldLogFile ? `Read ${index + 1}/${total}: ${entry.filename}` : undefined
      });
    }

    const dataFor = entry => entry ? parsed.get(entry.filename) : null;
    const followers = followersFiles.flatMap(entry => listHandles(dataFor(entry)));
    const following = listHandles(dataFor(followingFile));
    const pending = listHandles(dataFor(pendingFile), true);
    const incomingPending = listHandles(dataFor(incomingPendingFile), true);
    const closeFriends = new Set(listHandles(dataFor(closeFriendsFile), true));
    const followerSet = new Set(followers);
    const followingSet = new Set(following);

    const profile = dataFor(profileFile);
    const profileUser = profile?.profile_user?.[0]?.string_map_data || {};
    const ownUsername = normalize(profileUser.Username?.value || '');
    const ownDisplayName = String(profileUser.Name?.value || '').trim();

    onProgress({
      percent: 89,
      message: 'Analyzing follows and conversations…',
      log: `Relationship sources indexed: ${followers.length} followers, ${following.length} following, ${pending.length} outgoing requests, ${incomingPending.length} incoming requests.`
    });

    const interactions = new Map();
    const groups = new Map();
    const dmAliases = new Map();
    let totalMessages = 0;

    for (const entry of messagesFiles) {
      const thread = dataFor(entry);
      if (!thread) continue;
      const participants = (thread.participants || []).map(person => String(person?.name || '').trim()).filter(Boolean);
      const participantKeys = participants.map(normalize);
      const isGroup = participants.length > 2;
      const folderIdentity = getFolderIdentity(entry.filename);
      const title = String(thread.title || '').trim();
      const messages = Array.isArray(thread.messages) ? thread.messages : [];
      totalMessages += messages.length;
      const latestMessage = messages.reduce((latest, message) => Math.max(latest, Number(message?.timestamp_ms) || 0), 0);

      if (isGroup) {
        const groupId = `group:${normalize(folderIdentity || title || entry.filename)}`;
        const previous = groups.get(groupId) || {
          id: groupId,
          label: title || folderIdentity || 'Group chat',
          members: participants,
          messages: 0,
          last: 0,
          active: true
        };
        previous.messages += messages.length;
        previous.last = Math.max(previous.last, latestMessage);
        previous.active = previous.active && thread.is_still_participant !== false;
        previous.members = [...new Set([...previous.members, ...participants])];
        groups.set(groupId, previous);
        continue;
      }

      const otherParticipant = participants.find((name, index) => {
        const key = participantKeys[index];
        return key !== ownUsername && key !== normalize(ownDisplayName);
      });
      const handle = normalize(folderIdentity || otherParticipant || '');
      if (!handle) continue;
      if (otherParticipant) dmAliases.set(handle, otherParticipant);

      let sent = 0;
      let received = 0;
      for (const message of messages) {
        const sender = normalize(message?.sender_name);
        const fromMe = sender === ownUsername || sender === normalize(ownDisplayName);
        if (fromMe) sent += 1;
        else received += 1;
      }
      const stats = makeStats(interactions, handle);
      stats.out += sent;
      stats.in += received;
    }

    const activityEntries = activityFiles.flatMap(task => findMany(task.match).map(entry => ({ entry, key: task.key })));
    const activityTotal = activityEntries.length;
    for (let index = 0; index < activityEntries.length; index += 1) {
      const { entry, key } = activityEntries[index];
      const data = dataFor(entry);
      const activityItems = Array.isArray(data)
        ? data
        : data && typeof data === 'object'
          ? Object.values(data).flatMap(value => Array.isArray(value) ? value : [value])
          : [];
      for (const item of activityItems) {
        const owner = activityOwner(item, key);
        if (owner) makeStats(interactions, owner)[key] += 1;
      }
      const shouldLogActivity = index === 0 || index === activityTotal - 1 || (index + 1) % 5 === 0;
      onProgress({
        percent: 89 + Math.round(((index + 1) / Math.max(activityTotal, 1)) * 8),
        message: `Counting interactions… ${index + 1} of ${Math.max(activityTotal, 1)} activity files`,
        log: shouldLogActivity ? `Processed activity file ${index + 1}/${activityTotal}: ${entry.filename}` : undefined
      });
    }

    const names = new Set([
      ...followers, ...following, ...pending, ...incomingPending, ...interactions.keys()
    ]);
    const nodes = [{ id: 'me', name: 'You', label: 'You', aliases: [ownUsername, ownDisplayName].filter(Boolean), type: 'self', val: 12 }];
    for (const handle of names) {
      const stats = interactions.get(handle) || EMPTY_STATS();
      const display = dmAliases.get(handle);
      const isHandleLike = /^[a-z0-9._]+$/i.test(handle);
      nodes.push({
        id: handle,
        name: display || `@${handle}`,
        label: isHandleLike ? `@${handle}` : handle,
        username: handle,
        type: 'person',
        val: Math.min(12, 3 + Math.log2(1 + stats.out + stats.in + stats.likes + stats.comments + stats.storyLikes))
      });
    }
    for (const group of groups.values()) {
      nodes.push({
        ...group,
        name: group.label,
        type: 'group',
        val: 7
      });
    }

    const edges = [];
    for (const handle of names) {
      const mutual = followerSet.has(handle) && followingSet.has(handle);
      const follows = followingSet.has(handle);
      const followsYou = followerSet.has(handle);
      const stats = interactions.get(handle) || EMPTY_STATS();
      const hasTwoWayMessages = stats.out > 0 && stats.in > 0;
      const contentInteractions = stats.likes + stats.likedComments + stats.comments + stats.storyViews + stats.storyLikes + stats.saves + stats.polls;
      const repeatedTwoWayInteraction = hasTwoWayMessages && (
        stats.out + stats.in >= 12 || stats.comments >= 3 || stats.storyLikes >= 3 || contentInteractions >= 8
      );

      let type = '';
      let reason = '';
      if (repeatedTwoWayInteraction) {
        type = 'Close friend';
        reason = 'Frequent two-way conversation and repeated interactions';
      } else if (mutual) {
        type = 'Friend';
        reason = 'You follow each other';
      } else if (hasTwoWayMessages) {
        type = 'Friend';
        reason = 'Two-way direct-message conversation';
      } else if (pending.includes(handle)) {
        type = 'Ghosted';
        reason = 'Your follow request is pending · review manually if you want to mark this as Crush';
      } else if (followsYou && !follows) {
        type = 'Fan';
        reason = 'Follows you, but you do not follow back';
      } else if (incomingPending.includes(handle)) {
        type = 'Fan';
        reason = 'Sent you a follow request';
      } else if (follows && !followsYou) {
        type = contentInteractions > 0 ? 'Celebrity' : 'Ghosted';
        reason = contentInteractions > 0
          ? 'You follow this account and have interacted with its content; no follow-back is recorded'
          : 'You follow this account, but it does not follow you back';
      } else if (contentInteractions > 0 || stats.out > 0 || stats.in > 0) {
        type = 'Ghosted';
        reason = 'One-way messages or content interaction';
      }

      if (type) {
        edges.push({
          source: 'me', target: handle, type, reason,
          stats: { ...stats }, manual: false,
          pending: pending.includes(handle),
          inInstagramCloseFriendsList: closeFriends.has(handle)
        });
      }
    }

    // Keep only the five strongest Celebrity candidates. Rank them by the
    // content interactions already used to qualify the Celebrity relationship.
    // The remaining one-way accounts stay in the graph as Ghosted connections.
    const rankedCelebrities = edges
      .filter(edge => edge.type === 'Celebrity')
      .map(edge => ({
        edge,
        score: edge.stats.likes + edge.stats.likedComments + edge.stats.comments
          + edge.stats.storyViews + edge.stats.storyLikes + edge.stats.saves + edge.stats.polls
      }))
      .sort((a, b) => b.score - a.score || String(a.edge.target).localeCompare(String(b.edge.target)));

    rankedCelebrities.forEach(({ edge, score }, index) => {
      edge.celebrityScore = score;
      if (index < 5) {
        edge.celebrityRank = index + 1;
        edge.reason = `Top 5 Celebrity · Rank #${index + 1} · ${score.toLocaleString()} recorded content interactions`;
      } else {
        edge.type = 'Ghosted';
        edge.reason = `One-way follow and content interaction; below the top 5 Celebrity profiles (${score.toLocaleString()} recorded interactions)`;
      }
    });

    onProgress({
      percent: 98,
      message: 'Selecting the top five celebrity profiles…',
      log: `Ranked ${rankedCelebrities.length} Celebrity candidates by recorded content interactions; kept ${Math.min(5, rankedCelebrities.length)} as Celebrity.`
    });

    for (const group of groups.values()) {
      edges.push({
        source: 'me',
        target: group.id,
        type: 'Bethak',
        reason: `${group.active ? 'Active member' : 'Former member'} · ${group.messages.toLocaleString()} messages`,
        stats: { messages: group.messages, last: group.last },
        manual: false
      });
    }

    onProgress({
      percent: 98,
      message: 'Building the social graph…',
      log: `Classified ${edges.length} connections across ${nodes.length} nodes, including ${groups.size} group chats.`
    });

    const summary = {
      followers: followers.length,
      following: following.length,
      mutual: followers.filter(handle => followingSet.has(handle)).length,
      groups: groups.size,
      messages: totalMessages,
      profiles: names.size,
      celebrities: Math.min(5, rankedCelebrities.length)
    };

    const notes = [
      'Close friend is estimated from repeated, two-way messages and interactions. The Instagram Close Friends list is not used as the sole signal.',
      'Fan means an account follows you without a follow-back. Celebrity is a heuristic, not verified public-figure status: only the top five qualifying accounts are labeled Celebrity, ranked by total recorded likes, liked comments, comments, story views, story likes, saves and poll interactions. Other qualifying one-way accounts are labeled Ghosted.',
      'Ghosted means the export shows a one-way follow, message, or content interaction.',
      'Crush is a manual label for pending follow-request candidates. Gender and shared friends cannot be reliably established from this export alone.',
      'Bethak includes group chats in your export, including chats where you are no longer a member.'
    ];

    onProgress({ percent: 100, message: 'Your social map is ready.', log: 'Archive analysis finished. Passing the graph to the visual layout engine.' });
    return { nodes, edges, summary, types: CONNECTION_TYPES, notes };
  } finally {
    await zipReader.close();
  }
}
