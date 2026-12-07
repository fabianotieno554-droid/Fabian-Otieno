# SafariQuest Security Specification & Firestore Rules Audit

## 1. Data Invariants
1. **Identity Integrity:** Every `UserPublic`, `UserPrivate`, and `Booking` document created by a client must stamp `ownerId` / `uid` strictly equal to `request.auth.uid`, and `request.auth.token.email_verified == true` is required for all authenticated writes.
2. **Privilege Escalation Prevention:** Clients cannot assign themselves `role: "admin"` or `role: "agent"` during profile creation or update. Only the bootstrapped admin (`fabianotieno554@gmail.com` with `email_verified == true`) or an existing doc in `/admins/{uid}` grants admin access.
3. **PII Isolation (Split Collection):** Email, phone, and traveler loyalty identifiers live under `/users/{userId}/private/profile` and are never exposed on `/users/{userId}`.
4. **Booking Lifecycle & Terminal State Locking:** Once a booking status reaches `'cancelled'`, non-admin owners cannot mutate it. Owners may only update allowed fields (`travelDate`, `guestsCount`, `paymentType`, `mpesaCode`, `notes`, `status`, `totalAmountKES`, `depositAmountKES`, `revisionCount`, `updatedAt`) when transitioning non-cancelled bookings, while `ownerId`, `id`, and `createdAt` remain strictly immutable.
5. **Catalog Update Integrity:** Only verified admins may create or update `/tourPackages/{packageId}` live pricing, duration, meal plan, or description overrides.
6. **Temporal Integrity & Path Hardening:** All path variables (`userId`, `bookingId`, `packageId`) must pass `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars), and `createdAt`/`updatedAt` timestamps must match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated write to `/bookings/SQ-999999`. -> `PERMISSION_DENIED`
2. Authenticated write with `email_verified == false` to `/users/uid1`. -> `PERMISSION_DENIED`
3. User attempting self-elevation (`role: "admin"`) on `/users/{uid}` create. -> `PERMISSION_DENIED`
4. User attempting role mutation (`role: "admin"`) on `/users/{uid}` update. -> `PERMISSION_DENIED`
5. Shadow field injection (`isVerifiedAdmin: true`) on `/bookings/{id}` create or update. -> `PERMISSION_DENIED`
6. Cross-user PII read (`get /users/victim/private/profile`) by another signed-in user. -> `PERMISSION_DENIED`
7. Blanket list scrape (`list /bookings`) without `ownerId == request.auth.uid`. -> `PERMISSION_DENIED`
8. Spoofing `ownerId` on `/bookings/{id}` create (`ownerId != request.auth.uid`). -> `PERMISSION_DENIED`
9. Mutating immutable `createdAt` or `ownerId` on `/bookings/{id}` update. -> `PERMISSION_DENIED`
10. Updating a booking after terminal status `'cancelled'` by non-admin owner. -> `PERMISSION_DENIED`
11. Non-admin modifying `/tourPackages/pkg-mara-safari` pricing (`pricePerPersonKES: 1`). -> `PERMISSION_DENIED`
12. Over-length ID / resource poisoning (`1500`-char string in `packageName` or invalid document ID). -> `PERMISSION_DENIED`
13. Non-admin setting `status: "confirmed"` or `quotedAmountKES` on `/customerRequirements/{reqId}` create or update. -> `PERMISSION_DENIED`
14. Cross-customer `/customerRequirements` list or update access by a different verified user. -> `PERMISSION_DENIED`

