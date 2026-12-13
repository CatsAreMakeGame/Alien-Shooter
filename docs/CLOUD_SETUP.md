# Firebase saves

Guest progress stays in the browser. Firebase Authentication signs in account holders, and Cloud Firestore stores one save document per Firebase user. The existing website access gate is independent of player accounts.

## Connect the production project

1. Open [Firebase Console](https://console.firebase.google.com/) with the Google account that should own the game. Create or select the game's Firebase project. Use the free Spark plan if its quotas suit the game.
2. In **Authentication → Sign-in method**, enable **Email/Password**. Add `catsaremakegame.github.io` under **Authentication → Settings → Authorized domains**.
3. In **Firestore Database**, create the default database in production mode. In its **Rules** tab, paste the repository's [firestore.rules](../firestore.rules) and publish. If this project already serves other apps, review the combined rules before changing them. You can also deploy these rules to the selected project using `firebase deploy --only firestore:rules --project PROJECT_ID`.
4. In **Project settings → Your apps**, register a Web app and copy its Firebase web configuration into [js/cloud-config.js](../js/cloud-config.js). Use the web app config only. Keep service-account credentials out of the repository. The game keeps using the existing local preview store until the web app configuration is present.

## Accounts and progress

- The game maps usernames to Firebase email/password sign-ins internally. The generated email addresses do not receive password-reset mail.
- To carry over a preview account, create the Firebase account from the same browser with the matching preview username and password and leave the progress option checked. If the preview identity matches, the game migrates its save. Otherwise, it uses Guest progress from that browser. This import occurs only on Firebase sign-up.
- A Firebase account keeps a browser backup if uploads fail and queues retries. A transaction rejects uploads older than the server's current save. The newest Firebase sign-in takes over. A replaced client stops its run, and Firestore rejects writes presenting its previous session token. The Owner Panel is enabled only for the account whose Firebase UID has an entry in the `gameOwners` collection. Combat, inventories and loot are still calculated in the browser.
- Verify by creating a test account, earning progress, and signing in using a different browser. Verify that Guest progress remains separate and that one account cannot fetch another account's save.
- These rules protect saves from access by other accounts. The browser still calculates gameplay, so this is not a server-authoritative economy.

## Owner grants

The Owner Panel looks up the recipient by their registered game username. Existing players register their username when they sign in to this build. Remote grants are queued. The recipient collects them on sign-in or through **Account & Cloud Save → Sync now** from the main menu. Each grant is applied and marked in the same Firestore transaction.

In Firestore Console, an operator can also create a document under `ownerGrants/<recipient Firebase UID>/pending/<new document ID>`. Use the player's UID from Authentication. Add `state` as the string `pending`, `createdAt` as a Timestamp, `kind` as `item` (give), `set` (set quantity or remove), or `level` (change level), `item` as the item ID (empty string for level), and `amount` as an integer. Use 1 or -1 for level changes. To remove a quantity manually, use `kind: item`, the normal item ID, and a negative integer. For example, use `item: credit` and `amount: -11` to subtract 11 Credits. A negative `amount` also subtracts when `kind` is `set`. Use Build 117 or later to collect a negative-amount grant. Existing `remove-` grants still work. Removing more than the player owns sets the quantity to zero. The game retains the player’s last spaceship. For an already applied grant, queue a removal rather than deleting the grant record. The game will mark the document when it handles the grant.
