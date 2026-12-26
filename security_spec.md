# Kora Security Specification

## Data Invariants
1. No PII (`email`, phone, address) is stored in any Firestore document.
2. Every user profile, chat thread, and message under `/users/{userId}` is strictly owner-only (`request.auth.uid == userId` with `email_verified == true`).
3. All paths default-deny (`allow read, write: if false`).
4. Server timestamps (`request.time`) are enforced on `createdAt` and `updatedAt`.
5. Legacy optional fields (`username` on profile, `image*` on past messages) remain validated so previously created records stay accessible.
