import React, { useCallback, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import SigmaGraph from './SigmaGraph.jsx';
import { parseInstagramArchive } from './parseInstagram.js';
import './style.css';

const colors = {
  Friend: '#8daedb',
  'Close friend': '#e7a4bd',
  Fan: '#d9ba72',
  Celebrity: '#bc9be8',
  Crush: '#f08d9d',
  Ghosted: '#71849f',
  Bethak: '#83c9b2'
};

function App() {
  const [file, setFile] = useState(null);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, message: '' });
  const [logs, setLogs] = useState([]);
  const [mapLoading, setMapLoading] = useState(false);
  const [error, setError] = useState('');
  const [hidden, setHidden] = useState([]);
  const [showUnlinked, setShowUnlinked] = useState(false);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const [overrides, setOverrides] = useState({});
  const [graphStats, setGraphStats] = useState({ nodes: 0, edges: 0, groups: 0, linkedProfiles: 0, unlinkedProfiles: 0 });
  const graphControls = useRef({ fit: null, focus: null, search: null });

  const addLog = useCallback((message, level = 'info') => {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      time: new Date().toLocaleTimeString(),
      message,
      level
    };
    setLogs(current => [...current.slice(-49), entry]);
    if (level === 'error') console.error(`[Circle] ${message}`);
    else if (level === 'warn') console.warn(`[Circle] ${message}`);
    else console.info(`[Circle] ${message}`);
  }, []);

  const handleProgress = useCallback(update => {
    setProgress({ percent: update.percent ?? 0, message: update.message || 'Working…' });
    if (update.log) addLog(update.log, update.level || 'info');
  }, [addLog]);

  const upload = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setData(null);
    setSelected(null);
    setLogs([]);
    setMapLoading(false);
    setGraphStats({ nodes: 0, edges: 0, groups: 0, linkedProfiles: 0, unlinkedProfiles: 0 });
    setProgress({ percent: 1, message: 'Preparing your archive…' });
    addLog(`Selected ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB).`);
    try {
      const result = await parseInstagramArchive(file, handleProgress);
      addLog(`Archive analyzed: ${result.nodes.length} source items and ${result.edges.length} relationship records.`);
      addLog('Preparing a community-first map; your profile appears only in group chats that list you as a participant.');
      setMapLoading(true);
      setData(result);
      setHidden([]);
      setShowUnlinked(false);
      setOverrides({});
      setQuery('');
    } catch (cause) {
      addLog(cause?.message || 'Could not read this ZIP archive.', 'error');
      setError(cause?.message || 'Could not read this ZIP. Please use the original Instagram data export.');
    } finally {
      setBusy(false);
    }
  };

  const graphData = useMemo(() => {
    if (!data) return { nodes: [], links: [] };
    const links = data.edges.map(edge => ({ ...edge, type: overrides[edge.target] || edge.type }));
    return { nodes: data.nodes, links };
  }, [data, overrides]);

  const relationshipCounts = useMemo(() => {
    const counts = Object.fromEntries((data?.types || []).map(type => [type, 0]));
    for (const edge of graphData.links) counts[edge.type] = (counts[edge.type] || 0) + 1;
    return counts;
  }, [data, graphData.links]);

  const toggle = type => setHidden(current => current.includes(type)
    ? current.filter(item => item !== type)
    : [...current, type]);

  const reset = () => {
    setData(null);
    setFile(null);
    setSelected(null);
    setError('');
    setLogs([]);
    setMapLoading(false);
    setProgress({ percent: 0, message: '' });
    setHidden([]);
    setShowUnlinked(false);
    setQuery('');
    setGraphStats({ nodes: 0, edges: 0, groups: 0, linkedProfiles: 0, unlinkedProfiles: 0 });
  };

  const jumpToSearch = () => graphControls.current.search?.(query);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand"><span className="brand-mark">c</span><span>circle</span><span className="brand-divider" /><span className="brand-subtitle">your social universe</span></div>
        <div className="privacy-indicator"><span /> processed on this device</div>
      </header>

      {!data ? (
        <main className="welcome-screen">
          <div className="welcome-orbit orbit-one" />
          <div className="welcome-orbit orbit-two" />
          <section className="welcome-copy">
            <div className="eyebrow">A MAP OF YOUR INSTAGRAM WORLD</div>
            <h1>Every connection<br /><em>has a place.</em></h1>
            <p>Bring your Instagram archive into a quiet, explorable constellation. Your follows, conversations and shared groups stay on this device.</p>
            <div className="upload-panel">
              <div className="upload-glyph">✳</div>
              <h2>Bring your Instagram archive</h2>
              <p>Choose the complete ZIP you downloaded from Instagram.</p>
              <label className={`file-picker ${busy ? 'disabled' : ''}`}>
                <span className="file-picker-name">{file ? file.name : 'Choose ZIP file'}</span>
                <span className="file-picker-action">Browse</span>
                <input type="file" accept=".zip,application/zip" disabled={busy} onChange={event => setFile(event.target.files?.[0] || null)} />
              </label>
              <button className="primary-button" disabled={!file || busy} onClick={upload}>
                {busy ? 'Reading your archive…' : 'Create my constellation'} <span>↗</span>
              </button>
              {busy && (
                <div className="progress-area" aria-live="polite">
                  <div className="progress-track"><div className="progress-fill" style={{ width: `${progress.percent}%` }} /></div>
                  <div className="progress-copy"><span>{progress.message}</span><b>{progress.percent}%</b></div>
                </div>
              )}
              {error && <p className="error-message">{error}</p>}
              {logs.length > 0 && (
                <div className="processing-log" aria-live="polite">
                  <div className="log-heading"><span>Activity</span><span>{logs.length} events</span></div>
                  <div className="log-lines">{logs.slice(-6).map(entry => <div className={`log-line ${entry.level}`} key={entry.id}><time>{entry.time}</time><span>{entry.message}</span></div>)}</div>
                </div>
              )}
            </div>
            <div className="privacy-note">Private by design · no account · no upload · no database</div>
          </section>
        </main>
      ) : (
        <main className="universe-workspace">
          <section className="universe-heading">
            <div>
              <div className="eyebrow">YOUR SOCIAL UNIVERSE</div>
              <h1>Your constellation<span>.</span></h1>
              <p>Each line is a recorded group membership. People in several groups sit between their hubs; no friendships are guessed.</p>
            </div>
            <div className="heading-stats">
              <div><strong>{graphStats.linkedProfiles.toLocaleString()}</strong><span>linked profiles</span></div>
              <div><strong>{graphStats.unlinkedProfiles.toLocaleString()}</strong><span>unlinked profiles</span></div>
              <div><strong>{graphStats.edges.toLocaleString()}</strong><span>membership links</span></div>
              <div><strong>{graphStats.groups.toLocaleString()}</strong><span>group hubs</span></div>
            </div>
            <button className="quiet-button upload-another" onClick={reset}>New archive <span>↗</span></button>
          </section>

          <section className="network-layout">
            <aside className="filter-panel">
              <div className="panel-overline">YOUR CONNECTIONS</div>
              <div className="filter-heading"><h2>Relationship</h2><button onClick={() => setHidden(hidden.length === data.types.length ? [] : data.types)}>{hidden.length === data.types.length ? 'Show all' : 'Clear'}</button></div>
              <p className="filter-description">Filter profiles by how they connect to you.</p>
              <div className="filter-list">
                {data.types.map(type => (
                  <label className={`relationship-filter ${hidden.includes(type) ? 'is-hidden' : ''}`} key={type}>
                    <input type="checkbox" checked={!hidden.includes(type)} onChange={() => toggle(type)} />
                    <span className="filter-swatch" style={{ background: colors[type] }} />
                    <span className="filter-name">{type}</span>
                    <span className="filter-count">{relationshipCounts[type] || 0}</span>
                  </label>
                ))}
              </div>
              <div className="degree-legend">
                <div className="panel-overline">NODE ACTIVITY</div>
                <div className="degree-steps">
                  <span><i className="degree-blue" /> few</span>
                  <span><i className="degree-cream" /> some</span>
                  <span><i className="degree-orange" /> many</span>
                  <span><i className="degree-red" /> most</span>
                </div>
                <p>Colour and size reflect the number of group links, not popularity.</p>
              </div>
              <div className="map-meaning"><span className="meaning-star">✦</span><p><b>What a line means</b><br />Both items appear in the same Instagram group chat. Its label says <i>Member</i> or <i>Former member</i>.<br /><br /><b>How to read a node</b><br />Names appear once a dot is large enough on screen: zoom in, or move the mouse near it. Hover a dot to name it and every directly connected person or group. Click it for Member / Former member details.</p></div>
            </aside>

            <section className="map-panel">
              <div className="map-toolbar">
                <div className="search-box">
                  <span className="search-icon">⌕</span>
                  <input
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    onKeyDown={event => { if (event.key === 'Enter') jumpToSearch(); }}
                    placeholder="Search people or groups…"
                    aria-label="Search people or groups"
                  />
                  {query && <button className="clear-search" onClick={() => setQuery('')} aria-label="Clear search">×</button>}
                </div>
                <div className="map-actions">
                  <button className={`quiet-button ${showUnlinked ? 'button-active' : ''}`} onClick={() => setShowUnlinked(value => !value)}>
                    {showUnlinked ? 'Hide unlinked' : `Show unlinked (${graphStats.unlinkedProfiles.toLocaleString()})`}
                  </button>
                  <button className="quiet-button reset-button" onClick={() => graphControls.current.fit?.()}>↺ <span>Reset view</span></button>
                </div>
              </div>
              <div className="graph-viewport">
                <SigmaGraph
                  nodes={graphData.nodes}
                  links={graphData.links}
                  hiddenTypes={hidden}
                  showUnlinked={showUnlinked}
                  query={query}
                  controls={graphControls.current}
                  onSelectNode={setSelected}
                  onLoadingChange={setMapLoading}
                  onLog={addLog}
                  onGraphStats={setGraphStats}
                />
                {mapLoading && (
                  <div className="map-loading" role="status" aria-live="polite">
                    <div className="loading-orbit"><i /><i /><i /></div>
                    <strong>Gathering the stars</strong>
                    <span>Running ForceAtlas2 on real group memberships…</span>
                  </div>
                )}
                {!mapLoading && graphStats.nodes === 0 && (
                  <div className="empty-network">No visible connections with these filters.</div>
                )}
                <div className="map-hint">Drag to explore <span>·</span> Scroll to zoom <span>·</span> Hover to name every direct connection <span>·</span> Click for details</div>
              </div>
            </section>
          </section>

          {selected && (
            <section className="detail-panel">
              <div className="detail-main">
                <div className="panel-overline">{selected.type === 'group' ? 'GROUP CHAT' : selected.type === 'self' ? 'YOUR PROFILE' : 'INSTAGRAM PROFILE'}</div>
                <h2>{selected.name || selected.label || selected.username || selected.id}</h2>
                {selected.graphContextLabel && <div className="detail-context">{selected.graphContextLabel}</div>}
                <p>{selected.type === 'group'
                  ? `${selected.active === false ? 'Former group' : 'Group chat'} · ${(selected.members || []).length.toLocaleString()} members listed in the export`
                  : selected.type === 'self'
                    ? 'Your account · connected only through recorded group membership'
                    : selected.synthetic
                    ? 'Group participant · a separate profile record was not present in the export'
                    : selected.username ? `@${selected.username}` : 'Profile in your Instagram archive'}</p>
              </div>
              <div className="detail-facts">
                {selected.type !== 'group' && selected.relationshipType && (
                  <span className="detail-chip" style={{ borderColor: colors[selected.relationshipType], color: colors[selected.relationshipType] }}>
                    {selected.relationshipType} · {selected.relationshipReason}
                  </span>
                )}
                {selected.type !== 'group' && selected.inInstagramCloseFriendsList && <span className="detail-chip">On your Instagram Close Friends list</span>}
                {(selected.graphGroups || selected.groups || []).map(group => (
                  <span className="detail-chip" key={group.id} title={group.connectionDescription || `${group.connectionLabel} · ${group.name}`}>
                    {group.connectionLabel || (group.active === false ? 'Former member' : 'Member')} · {group.name}
                  </span>
                ))}
                {selected.type === 'group' && selected.members?.length > 0 && (
                  <>
                    <span className="detail-chip">{selected.members.length} participants in export</span>
                    {(selected.graphMembers?.length ? selected.graphMembers : selected.members.map(name => ({ id: name, name, connectionLabel: selected.active === false ? 'Former member' : 'Member' })))
                      .slice(0, 10)
                      .map(member => (
                        <span className="detail-chip" key={member.id} title={member.connectionDescription || member.name}>
                          {member.connectionLabel || 'Member'} · {member.name}
                        </span>
                      ))}
                    {selected.members.length > 10 && <span className="detail-chip">+{selected.members.length - 10} more</span>}
                  </>
                )}
                {selected.pending && (
                  <button className="crush-button" onClick={() => setOverrides(current => ({ ...current, [selected.id]: current[selected.id] === 'Crush' ? 'Ghosted' : 'Crush' }))}>
                    {overrides[selected.id] === 'Crush' ? 'Remove Crush label' : 'Mark as Crush'}
                  </button>
                )}
                {selected.username && !selected.synthetic && (
                  <a className="profile-link" href={`https://www.instagram.com/${encodeURIComponent(selected.username)}/`} target="_blank" rel="noreferrer">Open Instagram ↗</a>
                )}
              </div>
              <button className="detail-close" onClick={() => setSelected(null)} aria-label="Close details">×</button>
            </section>
          )}

          <details className="diagnostics-panel">
            <summary>Processing details <span>{logs.length} events</span></summary>
            <div className="log-lines">{logs.map(entry => <div className={`log-line ${entry.level}`} key={entry.id}><time>{entry.time}</time><span>{entry.message}</span></div>)}</div>
          </details>
        </main>
      )}

      <footer className="app-footer"><span>circle <i>·</i> a softer way to see your social world</span><span>All archive analysis stays in this browser</span></footer>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
