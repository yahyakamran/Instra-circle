const RELATIONSHIP_LABEL_COLORS = {
  Friend: '#b8d2f5',
  'Close friend': '#f0b4cf',
  Fan: '#f0d99d',
  Celebrity: '#d5b8ff',
  Crush: '#ffb3bd',
  Ghosted: '#a7b6ca',
  Bethak: '#9ae8d7'
};

const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const normalize = value => clean(value).replace(/^@/, '').toLocaleLowerCase();

/**
 * Canvas labels stay quiet by default: only the owner profile is labelled.
 * While a node is hovered/searched, reveal its identity and direct neighbours.
 */
export function getCanvasNodeLabel(node, revealNeighborhood = false) {
  const baseLabel = clean(node?.baseLabel || '');
  const hoverLabel = clean(node?.hoverLabel || baseLabel);
  if (revealNeighborhood) return hoverLabel;
  return node?.kind === 'self' || node?.type === 'self' ? baseLabel : '';
}

function shorten(value, limit = 54) {
  const text = clean(value);
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(1, limit - 1)).trimEnd()}…`;
}

function countLabel(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function personalConnectionContext(relationship, node, relationType) {
  const reason = clean(relationship?.reason || node?.relationshipReason).toLocaleLowerCase();
  const pending = Boolean(relationship?.pending || node?.pending);
  const closeFriendsListed = Boolean(relationship?.inInstagramCloseFriendsList || node?.inInstagramCloseFriendsList);

  if (relationType === 'Celebrity') {
    const rank = Number(relationship?.celebrityRank || node?.celebrityRank);
    const short = rank ? `Celebrity #${rank}` : 'Celebrity · top five';
    return { short, full: rank ? `Celebrity heuristic · top-five interaction rank #${rank}` : 'Celebrity heuristic · top-five interaction rank' };
  }
  if (relationType === 'Close friend') {
    return closeFriendsListed
      ? { short: 'Close friend · Close Friends list', full: 'Close friend · repeated two-way interaction · on Instagram Close Friends list' }
      : { short: 'Close friend', full: 'Close friend · repeated two-way interaction' };
  }
  if (relationType === 'Friend') {
    return reason.includes('follow each other')
      ? { short: 'Friend · mutual follow', full: 'Friend · you follow each other' }
      : { short: 'Friend · two-way DM', full: 'Friend · two-way direct-message conversation' };
  }
  if (relationType === 'Fan') {
    return reason.includes('sent you')
      ? { short: 'Fan · request received', full: 'Fan · sent you a follow request' }
      : { short: 'Fan · follows you', full: 'Fan · follows you without a follow-back' };
  }
  if (relationType === 'Crush') {
    return pending
      ? { short: 'Crush · request pending', full: 'Crush · pending follow request · manually marked' }
      : { short: 'Crush · manual label', full: 'Crush · manually marked' };
  }
  if (relationType === 'Ghosted') {
    return pending
      ? { short: 'Ghosted · request pending', full: 'Ghosted · your follow request is pending' }
      : { short: 'Ghosted · one-way', full: 'Ghosted · one-way follow, message or content interaction' };
  }
  return { short: 'Instagram profile', full: 'Instagram profile' };
}

/**
 * Build labels from fields actually present in the Instagram export and the
 * graph's real degree. `baseLabel` is used only for the owner node at rest;
 * `hoverLabel` is shown for a focused node and all of its direct neighbours.
 */
export function buildNodeLabels(node, relationship = null, degree = 0) {
  const kind = node?.type || (node?.synthetic ? 'person' : 'person');
  const safeDegree = Math.max(0, Number(degree) || 0);
  const detailName = clean(node?.name || node?.label || node?.id || 'Unknown');

  if (kind === 'group') {
    const groupName = detailName || 'Group chat';
    const active = node?.active !== false;
    const baseLabel = shorten(`${groupName} · Bethak`, 46);
    const hoverLabel = shorten(
      `${groupName} · Bethak · ${active ? 'Active' : 'Former'} · ${countLabel(safeDegree, 'member')}`,
      72
    );
    return {
      baseLabel,
      hoverLabel,
      labelColor: '#a1efdf',
      labelSize: 12,
      contextLabel: `Bethak · ${active ? 'Active group' : 'Former group'}`,
      accessibleLabel: hoverLabel
    };
  }

  if (kind === 'self') {
    const baseLabel = 'You';
    const hoverLabel = `${baseLabel} · Your profile · ${countLabel(safeDegree, 'group chat')}`;
    return {
      baseLabel,
      hoverLabel,
      labelColor: '#fff0c4',
      labelSize: 12,
      contextLabel: 'Your Instagram profile',
      accessibleLabel: hoverLabel
    };
  }

  const username = clean(node?.username).replace(/^@/, '');
  const displayName = detailName && !detailName.startsWith('@') && normalize(detailName) !== normalize(username)
    ? detailName
    : '';
  const identity = username
    ? (displayName ? `${displayName} (@${username})` : `@${username}`)
    : detailName;
  const relationType = relationship?.type || node?.relationshipType || '';
  const baseIdentity = identity || 'Instagram profile';
  const baseLabel = node?.synthetic
    ? shorten(`${baseIdentity} · Group-only`, 46)
    : relationType
      ? shorten(`${baseIdentity} · ${relationType}`, 48)
      : shorten(baseIdentity, 34);
  const groupContext = countLabel(safeDegree, 'group chat');
  const relationshipContext = relationType
    ? personalConnectionContext(relationship, node, relationType)
    : { short: 'Instagram profile', full: 'Instagram profile' };
  const contextLabel = node?.synthetic
    ? 'Group-only participant · no matching account record'
    : relationshipContext.full;

  const hoverContext = node?.synthetic
    ? `Group-only · ${groupContext}`
    : `${relationshipContext.short} · ${groupContext}`;
  const hoverIdentity = shorten(identity || 'Instagram profile', 36);
  const hoverLabel = shorten(`${hoverIdentity} · ${hoverContext}`, 76);
  return {
    baseLabel,
    hoverLabel,
    labelColor: RELATIONSHIP_LABEL_COLORS[relationType] || (node?.synthetic ? '#b4c2d2' : '#e2eaf7'),
    labelSize: 11,
    contextLabel,
    accessibleLabel: hoverLabel
  };
}

/** A group edge is labelled only with the membership status supported by export data. */
export function buildMembershipEdgeLabel(groupName, active = true) {
  const name = clean(groupName) || 'this group chat';
  const isActive = active !== false;
  const statusLabel = isActive ? 'Member' : 'Former member';
  return {
    label: statusLabel,
    labelColor: isActive ? '#b7f0e2' : '#d6bde7',
    color: isActive ? '#a8e8d8' : '#b7a0cd',
    membershipStatus: statusLabel,
    description: isActive
      ? `Listed as a participant in “${name}” in this Instagram export.`
      : `Listed as a former participant in “${name}” in this Instagram export.`,
    groupName: name
  };
}

