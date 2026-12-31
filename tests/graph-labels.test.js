import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMembershipEdgeLabel, buildNodeLabels, getCanvasNodeLabel } from '../src/graphLabels.js';

test('profile nodes get an identity, relationship and group-count label', () => {
  const labels = buildNodeLabels(
    { type: 'person', name: 'Ayesha Khan', username: 'ayesha.k', synthetic: false },
    { type: 'person', type: 'Close friend' },
    2
  );
  assert.equal(labels.baseLabel, 'Ayesha Khan (@ayesha.k) · Close friend');
  assert.match(labels.hoverLabel, /Close friend/);
  assert.match(labels.contextLabel, /repeated two-way interaction/);
  assert.match(labels.hoverLabel, /2 group chats/);
  assert.equal(labels.contextLabel, 'Close friend · repeated two-way interaction');
});

test('group hubs are labelled as active or former Bethaks with their member count', () => {
  const active = buildNodeLabels({ type: 'group', name: 'FAST batch chat', active: true }, null, 8);
  const former = buildNodeLabels({ type: 'group', name: 'Old hostel group', active: false }, null, 3);
  assert.equal(active.baseLabel, 'FAST batch chat · Bethak');
  assert.match(active.hoverLabel, /Bethak · Active · 8 members/);
  assert.match(former.hoverLabel, /Bethak · Former · 3 members/);
});

test('relationship context explains top-five rank, pending requests and Close Friends membership', () => {
  const celebrity = buildNodeLabels(
    { type: 'person', username: 'creator', name: '@creator' },
    { type: 'person', type: 'Celebrity', celebrityRank: 2 },
    1
  );
  const crush = buildNodeLabels(
    { type: 'person', username: 'pending_user', name: '@pending_user', pending: true },
    { type: 'person', type: 'Crush', pending: true },
    0
  );
  const close = buildNodeLabels(
    { type: 'person', username: 'close_user', name: '@close_user', inInstagramCloseFriendsList: true },
    { type: 'person', type: 'Close friend', inInstagramCloseFriendsList: true },
    1
  );
  assert.match(celebrity.hoverLabel, /Celebrity #2/);
  assert.match(celebrity.contextLabel, /rank #2/);
  assert.match(crush.hoverLabel, /request pending/);
  assert.match(crush.contextLabel, /pending follow request/);
  assert.match(close.hoverLabel, /Close Friends list/);
  assert.match(close.contextLabel, /on Instagram Close Friends list/);
});

test('group-only identities are marked instead of assigned a guessed relationship', () => {
  const labels = buildNodeLabels(
    { type: 'person', name: 'Unknown participant', username: '', synthetic: true },
    null,
    1
  );
  assert.equal(labels.baseLabel, 'Unknown participant · Group-only');
  assert.match(labels.hoverLabel, /Group-only/);
  assert.match(labels.contextLabel, /Group-only participant/);
});

test('membership edges distinguish current and former members without inventing a stronger tie', () => {
  const current = buildMembershipEdgeLabel('SDA team', true);
  const former = buildMembershipEdgeLabel('Old class chat', false);
  assert.equal(current.label, 'Member');
  assert.equal(current.groupName, 'SDA team');
  assert.match(current.description, /participant in “SDA team”/);
  assert.equal(former.label, 'Former member');
  assert.match(former.description, /former participant in “Old class chat”/);
});


test('only the owner profile is labelled on the resting canvas', () => {
  assert.equal(getCanvasNodeLabel({ kind: 'self', baseLabel: 'You', hoverLabel: 'You · Your profile · 2 group chats' }), 'You');
  assert.equal(getCanvasNodeLabel({ kind: 'person', baseLabel: 'Ayesha Khan (@ayesha)', hoverLabel: 'Ayesha Khan (@ayesha) · Friend' }), '');
  assert.equal(getCanvasNodeLabel({ kind: 'group', baseLabel: 'SDA team · Bethak', hoverLabel: 'SDA team · Bethak · Active · 8 members' }), '');
});

test('hover reveals the focused node and all direct-neighbour labels', () => {
  assert.equal(getCanvasNodeLabel({ kind: 'person', baseLabel: 'Ayesha', hoverLabel: 'Ayesha · Friend · 2 group chats' }, true), 'Ayesha · Friend · 2 group chats');
  assert.equal(getCanvasNodeLabel({ kind: 'group', baseLabel: 'SDA team', hoverLabel: 'SDA team · Bethak · Active · 8 members' }, true), 'SDA team · Bethak · Active · 8 members');
  assert.equal(getCanvasNodeLabel({ kind: 'person', baseLabel: 'You', hoverLabel: 'You · Your profile · 2 group chats' }, true), 'You · Your profile · 2 group chats');
});
