# Game Trades Club architecture

These diagrams are based on `functions/gtc`, `functions/gtc-game-ranks`, `apps/game-trades-club/src/index.tsx`, and the Appwrite port plan.

## 1. System architecture

```mermaid
flowchart LR
  subgraph Browser["apps/game-trades-club (Preact Site)"]
    UI[Pages & components]
    Q["@omnium/query<br/>TanStack hooks"]
    AW["@omnium/appwrite<br/>gtc.ts wrappers + Zod"]
    UI --> Q --> AW
  end

  subgraph Appwrite
    Auth[Auth<br/>Email OTP]
    Teams[Team: admins]
    DB[(TablesDB: gtc)]
    ST[(Storage<br/>listing-images<br/>profile-pictures<br/>game-images<br/>gtc-ranks-uploads)]
    RT[Realtime]
    FN["Function: gtc<br/>(trusted writes)"]
    RANKS["Function: gtc-game-ranks<br/>(admin CSV upload)"]
  end

  BGG[(BoardGameGeek<br/>API)]

  AW -- sign in / session --> Auth
  AW -- reads --> DB
  AW -- admin shop writes --> DB
  AW -- upload / preview --> ST
  AW -- execute action --> FN
  AW -- subscribe conversations --> RT
  FN --> DB
  FN --> ST
  FN -- enrich games --> BGG
  AW -- admin: upload CSV, execute {fileId} --> RANKS
  RANKS -- read + delete CSV --> ST
  RANKS -- check membership --> Teams
  RANKS -- upsert games, resync listings --> DB
  DB -.events.-> RT
  Teams -.permissions.-> DB
```

## 2. Data model

```mermaid
erDiagram
  PROFILES ||--o{ LISTINGS : owns
  GAMES ||--o{ LISTINGS : "copied onto"
  SHOPS |o--o{ LISTINGS : "preferred shop"
  LISTINGS ||--o{ LISTING_IMAGES : "has up to 3"
  LISTINGS |o--o{ CONVERSATIONS : "about"
  PROFILES ||--o{ CONVERSATIONS : "sender / recipient"
  CONVERSATIONS ||--o{ MESSAGES : contains
  TAXONOMY }o--o{ GAMES : "categoryIds, mechanicIds, ..."
  PROFILES ||--o| BGG_ACCOUNTS : "links (owner-only read)"

  PROFILES { string id PK "Appwrite user id" string name string avatarUrl }
  BGG_ACCOUNTS { string id PK "Appwrite user id" string username int ownedCount int forTradeCount string syncedAt }
  GAMES { string id PK "BGG id" string name int year float rating float weight string imageFileId }
  TAXONOMY { enum type string bggId string name }
  SHOPS { string id PK string name }
  LISTINGS { string userId string gameId enum condition int price enum status int imageCount string coverImageId bool hasUnread }
  LISTING_IMAGES { string listingId string ownerId string fileId string mimeType }
  CONVERSATIONS { string pairKey UK string senderId string recipientId string listingId string lastMessageAt string lastSenderId }
  MESSAGES { string conversationId string senderId string text }
```

## 3. Who can write what

```mermaid
flowchart TD
  W{Write type} -->|Shop create/update| A1["Client → TablesDB<br/>(team:admins only)"]
  W -->|Shop delete| F
  W -->|Image file upload| A2["Client → Storage<br/>(file perms user:caller)"]
  W -->|Profile, BGG link, listing, image record,<br/>conversation, message, read state| F["gtc Function<br/>validates with Zod, forces userId = caller"]
  F --> C1[ownership checks]
  F --> C2[3-image limit, atomic slot]
  F --> C3[pairKey dedupe]
  F --> C4[game denormalization + BGG sync<br/>create missing games from BGG]
  F --> C5[hasUnread recompute]
```

## 4. Sign-in

```mermaid
sequenceDiagram
  actor U as User
  participant App
  participant Auth as Appwrite Auth
  participant FN as gtc Function
  U->>App: email on /sign-in
  App->>Auth: createEmailToken(ID.unique(), email, phrase)
  Auth-->>U: email with 6-digit code + security phrase
  Auth-->>App: { userId, phrase } (existing account's id if the email is known)
  U->>App: code
  App->>Auth: createSession(userId, code)
  Auth-->>App: session cookie
  App->>FN: ensureProfile
  FN->>Auth: users.get
  FN->>FN: upsert profiles row if the name changed
  FN-->>App: { ok, id, created }
  opt account has no name yet
    U->>App: display name
    App->>Auth: account.updateName
    App->>FN: ensureProfile (copies the name to profiles)
  end
  App->>U: back to ?returnTo=
```

## 5. Creating a listing with images

```mermaid
sequenceDiagram
  actor S as Seller
  participant App
  participant FN as gtc Function
  participant DB as TablesDB
  participant ST as Storage
  participant BGG
  S->>App: Fill in form (game, condition, price, shop)
  App->>FN: createListing
  FN->>DB: check shop exists, load game
  opt game missing data
    FN->>BGG: fetch game info
    FN->>DB: upsert taxonomy + stats
    FN->>ST: cache cover in game-images
  end
  FN->>DB: create listing (game fields copied, read any)
  FN->>DB: refresh filterOptions
  FN-->>App: listingId
  loop each image (max 3)
    App->>App: remove metadata (GPS, EXIF, XMP), keep orientation
    App->>ST: upload to listing-images
    App->>FN: addListingImage {listingId, fileId}
    FN->>ST: check caller owns file + mime type
    FN->>DB: reserveImageSlot(max 3)
    alt slot available
      FN->>ST: lock file
      FN->>DB: create listingImages row, set coverImageId to oldest
    else limit reached or error
      FN->>DB: release slot (on error)
      FN->>ST: delete file
      FN-->>App: conflict / error
    end
  end
```

Owners can also add photos from the edit form, and remove them with `removeListingImage`. That makes the
next photo the cover, then deletes the row, frees the slot and deletes the file.

### Profile pictures

"Edit profile" uploads to `profile-pictures` the same way: metadata removed, and rights only for the
uploader. `setProfilePicture {fileId}` then checks, in this order:

1. The file has `delete("user:<caller>")`. Appwrite lets members grant rights only to themselves, so this
   proves who uploaded it.
2. Its type, as Appwrite detected it. A refused file is deleted.
3. The function replaces the file's rights with `read("user:<caller>")`. The member can't delete it any
   more, and the function can still tell whose it is.
4. `profiles.avatarUrl` changes to `profile-pictures/<fileId>`, only if it still holds the value that was
   just read. `packages/appwrite` turns that into a preview URL when it reads a profile.
5. The old file is deleted, if it is in this bucket and belongs to the caller.

The old file goes last, so a profile never points at a deleted file. If a step fails, the new file is
deleted, unless the profile may already use it. `fileId: null` removes the picture.

## 6. Messaging and unread state

```mermaid
sequenceDiagram
  actor B as Buyer
  actor O as Owner
  participant FN as gtc Function
  participant DB as TablesDB
  participant RT as Realtime
  B->>FN: startConversation {recipientId, listingId, text}
  FN->>FN: reject self / unknown recipient / listing not owned by recipient
  FN->>DB: find by pairKey
  alt not found
    FN->>DB: create conversation (409 → refetch existing)
  end
  FN->>DB: create message, update lastMessage*, buyer read time
  FN->>DB: recompute listing.hasUnread
  DB-->>RT: conversation updated
  RT-->>O: invalidate conversations query → unread badge
  O->>FN: markRead {conversationId}
  FN->>DB: set owner's lastReadAt, recompute hasUnread
  O->>FN: sendMessage {conversationId, text}
  FN->>FN: participant check
  FN->>DB: append message + update conversation
```

## 7. BoardGameGeek collection link and import

Only the member sees their BGG link and counts: `bggAccounts` rows are readable by their owner alone.

```mermaid
sequenceDiagram
  actor M as Member
  participant App
  participant FN as gtc Function
  participant DB as TablesDB
  participant BGG
  M->>App: BGG username on own /users/:id/bgg
  App->>FN: setBggUsername {username}
  FN->>BGG: collection?username=…&subtype=boardgame
  loop while 202 (collection being prepared), about 20 s
    FN->>BGG: retry
  end
  FN->>DB: upsert bggAccounts row (read user:id) with owned / for trade counts
  Note over App,FN: Each later visit to the tab sends refreshBggCollection (at most one BGG fetch a minute)
  M->>App: Import For Trade games (/import/bgg)
  App->>FN: listBggTrades
  FN->>BGG: collection
  FN->>DB: member's open/pending listings → alreadyListed
  FN-->>App: trades
  M->>App: tick games, set condition + price
  loop each ticked game
    App->>FN: createListing
    opt game not in catalog
      FN->>BGG: thing?id=…
      FN->>DB: create games row
    end
    FN->>DB: create listing
  end
```

## 8. Listing status

Nobody sets `status` by hand: `updateListing` refuses it, and it follows from the deal. The seller has these actions in the bar above their listing (`OwnerBar`); the buyer can cancel from their own thread. While a listing is Pending, its price, condition and game can't change and it can't be deleted. Browse shows Open and Pending listings, not Complete ones.

```mermaid
stateDiagram-v2
  [*] --> open: createListing
  open --> pending: answerOffer (accept)
  pending --> open: cancelDeal (seller or buyer)
  pending --> complete: completeListing
  open --> complete: completeListing (traded outside the club)
  complete --> open: reopenListing
  open --> [*]: deleteListing
  complete --> [*]: deleteListing
  note right of [*]
    On delete: images and files removed,
    conversations kept with listingId = null
  end note
```

## 9. Game catalog refresh (admin CSV upload)

```mermaid
flowchart LR
  Admin(["Admin at /admin/ranks"]) --> UP[Upload CSV to gtc-ranks-uploads]
  UP --> X["execute gtc-game-ranks {fileId} (async)"]
  X --> A{Caller in team admins?}
  A -- no --> F403[403, nothing written]
  A -- yes --> J[rankImports row: pending → running]
  J --> D[Download file from Storage]
  D --> V{"Header and every row valid (Zod)?"}
  V -- no --> E[failed + line-numbered errors]
  V -- yes --> U[Batch upsert games, 50 per batch]
  U --> L[resyncListings: copy updated game fields onto listings]
  L --> S[succeeded + counts]
  E --> DEL[Delete uploaded file]
  S --> DEL
  J -. polled every 2 s .-> Admin
```

## 10. App routes

```mermaid
flowchart TD
  H["/ Home"] --> BR["/browse"]
  BR --> LD["/listings/:id"]
  LD --> UP["/users/:id"]
  UP -->|own profile| UO["/users/:id/offers"]
  UO -->|open an offer| IN
  UP -->|own profile| UB["/users/:id/bgg"]
  UB -->|BGG linked| BI["/import/bgg"]
  LD -->|Message seller| IN["/inbox/:id"]
  HDR[Header] --> IN0["/inbox"] --> IN
  HDR --> AL["/add-listing"]
  HDR --> SH["/shops"]
  HDR -->|admins| AD["/admin/shops"]
  HDR -->|admins| AR["/admin/ranks"]
  X["anything else"] --> NF[NotFound]
```

## 9. Offers and deals

The rules are in `packages/schemas/src/offers.ts`; the actions are in `functions/gtc/src/offers.ts`.

```mermaid
sequenceDiagram
  actor S as Seller
  participant FN as gtc Function
  participant DB as TablesDB
  S->>FN: answerOffer {conversationId, version, answer: accept}
  FN->>DB: read listing, conversation, offer messages
  FN->>FN: offer from its newest message, offerActions(), version = the one seen
  FN->>DB: one transaction: create listingDeals/<listing>, create messages/<conversation>.<version + 1>, update conversation + listing
  alt refused (409, 404 or 500)
    FN->>DB: reload, then retry if nothing relevant changed, else explain
  end
  FN->>DB: hold the other buyers' offers, in batches
```

- Overlapping Appwrite commits can both update the same row (appwrite/appwrite#14489), so the two fixed row ids decide who wins, not the updates.
- The listing page and `/inbox` show the same thread component (`features/threads/Thread.tsx`). `/inbox` loads each conversation with its listing, because an offer's state depends on the listing's status. `/inbox` opens nothing by itself: opening a conversation marks it read.
- The offer columns on the conversation are a copy for display. Actions decide from the messages, and repair the copy when it is behind.
- Holding, releasing and closing other offers compares what is stored with the listing, so a run that crashed is finished by the next offer action on that listing. Until then `currentOfferState` gives the right state.
