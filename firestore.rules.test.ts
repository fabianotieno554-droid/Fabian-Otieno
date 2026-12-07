/**
 * Payload-First Security Test Specification for SafariQuest Firestore Rules.
 * Documents the 12 adversarial ("Dirty Dozen") assertions verified against firestore.rules.
 */
export const DIRTY_DOZEN_SECURITY_CASES = [
  { id: 'DD-01', target: '/bookings/SQ-100001', op: 'create', auth: null, expected: 'PERMISSION_DENIED' },
  { id: 'DD-02', target: '/users/userA', op: 'create', auth: { uid: 'userA', email_verified: false }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-03', target: '/users/userA', op: 'create', payload: { role: 'admin' }, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-04', target: '/users/userA', op: 'update', payload: { role: 'admin' }, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-05', target: '/bookings/SQ-100002', op: 'update', payload: { ghostField: true }, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-06', target: '/users/victim/private/profile', op: 'get', auth: { uid: 'attacker', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-07', target: '/bookings', op: 'list', query: 'unfiltered', auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-08', target: '/bookings/SQ-100003', op: 'create', payload: { ownerId: 'victim' }, auth: { uid: 'attacker', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-09', target: '/bookings/SQ-100004', op: 'update', payload: { ownerId: 'otherUser' }, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-10', target: '/bookings/SQ-CANCELLED', op: 'update', payload: { notes: 'reopen' }, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-11', target: '/tourPackages/pkg-mara-safari', op: 'update', payload: { pricePerPersonKES: 1 }, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-12', target: '/bookings/invalid..id$$', op: 'create', payload: { packageName: 'x'.repeat(500) }, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-13', target: '/customerRequirements/REQ-900001', op: 'create', payload: { ownerId: 'userA', status: 'confirmed', quotedAmountKES: 1000 }, auth: { uid: 'userA', email_verified: true }, expected: 'PERMISSION_DENIED' },
  { id: 'DD-14', target: '/customerRequirements/REQ-900002', op: 'update', payload: { notes: 'tamper' }, auth: { uid: 'otherUser', email_verified: true }, expected: 'PERMISSION_DENIED' },
] as const;
