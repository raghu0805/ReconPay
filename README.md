# ReconPay — GPay-Style Payment & Split Reconciliation App

Full-stack mobile-first application built with **React Native (Expo / Expo Router)** and a **Java 25 + Spring Boot 4.2** backend featuring an append-only double-entry ledger, pessimistic row locking (`SELECT ... FOR UPDATE`), idempotency keys, BCrypt-hashed 4-digit UPI PINs, and real-time WebSocket synchronization.

## Project Structure

```text
.
├── backend/                     # Java 25 + Spring Boot 4.2 REST + WebSocket API
│   ├── build.gradle
│   ├── gradlew.bat / gradlew
│   └── src/
│       ├── main/java/com/reconpay/
│       │   ├── common/          # ApiEnvelope, ApiException, GlobalExceptionHandler, MoneyUtils
│       │   ├── config/          # SecurityConfig, WebSocketConfig, DemoSeedRunner
│       │   ├── controller/      # Auth, Wallet, Transfer, Split, Notification controllers
│       │   ├── domain/          # JPA entities & enums (User, LedgerEntry, Split, SplitParticipant, SplitRevision, Notification, IdempotencyKey)
│       │   ├── dto/             # Validated request/response records
│       │   ├── repository/      # Spring Data JPA repositories with deterministic PESSIMISTIC_WRITE locks
│       │   ├── security/        # HS256 JwtService, JwtAuthFilter, AuthenticatedUser
│       │   ├── service/         # AuthService, PinService, IdempotencyService, LedgerService, P2pTransferService, SplitReconciliationService
│       │   └── websocket/       # ReconPayWebSocketHandler (/ws) & WebSocketSessionRegistry
│       ├── main/resources/
│       │   ├── application.yml           # Default local H2 (PostgreSQL mode) file DB
│       │   ├── application-postgres.yml  # PostgreSQL 15+ production profile
│       │   └── db/migration/V1__init_reconpay.sql
│       └── test/java/com/reconpay/       # Unit, concurrency, idempotency, reconciliation & WebSocket tests
├── mobile/                      # React Native + Expo SDK 58 (iOS / Android / Web)
│   ├── app/                     # Expo Router screens (Login/Register, Home, Splits, History, Alerts, Pay, Split Create & Detail)
│   └── src/                     # Theme tokens, API client, WebSocket client, Auth/ReconPay contexts, UPI PIN Sheet
└── e2e/                         # Playwright multi-user real-time browser tests
```

## Quick Start

### 1. Start the Java Backend (Port `8080`)
Uses a zero-config local H2 database in PostgreSQL compatibility mode by default (stored in `backend/data/reconpay`) and seeds 3 demo accounts (`Prasanna`, `Eswar`, and `Swaminathan`; PIN: `1234`, starting balance: `₹10,000.00`):

```powershell
cd backend
.\gradlew.bat bootRun
```

#### Using PostgreSQL 15+
Run with the `postgres` Spring profile against your `ReconPay` database (`jdbc:postgresql://localhost:5432/ReconPay`, schema defaults to `public` and is configurable via `DB_SCHEMA`):

```powershell
$env:SPRING_PROFILES_ACTIVE="postgres"
$env:DB_URL="jdbc:postgresql://localhost:5432/ReconPay"
$env:DB_USER="postgres"
$env:DB_PASSWORD="<your-postgres-password>"
$env:JWT_SECRET="<32+ char secret>"
.\gradlew.bat bootRun
```

#### Real SMS OTP Delivery (Phone Messages Instead of Server Logs)
By default, if no SMS API credentials are configured, OTP codes are logged to the Java backend console (`CONSOLE_SMS`). To deliver real SMS OTPs directly to mobile phones:

1. Copy `backend/.env.example` to `backend/.env` (or repo root `.env` — auto-loaded by `ReconPayApplication` on startup).
2. Configure **one** SMS provider:
   - **Traccar SMS Gateway (`TRACCAR_SMS_URL` + `TRACCAR_SMS_KEY`)**: Uses one personal Android phone on Wi-Fi/cloud via the open-source Traccar SMS Gateway APK — **₹0** extra cost and zero DLT registration.
   - **httpSMS (`HTTPSMS_API_KEY` + `HTTPSMS_FROM_NUMBER`)**: Android phone + SIM via `httpsms.com`.
   - **Fast2SMS (`FAST2SMS_API_KEY`)**: Indian `+91` SMS API (`FAST2SMS_ROUTE=q` or `otp`).
   - **Twilio (`TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM_NUMBER` or `TWILIO_MESSAGING_SERVICE_SID`)**: Global programmable SMS.
   - **Textbelt (`TEXTBELT_API_KEY`)** or **Webhook (`RECONPAY_OTP_WEBHOOK_URL`)**.
3. Restart the Java backend (`RECONPAY_OTP_PROVIDER=auto` detects configured credentials automatically and switches the channel to `SMS`).

### 2. Start the React Native / Expo Frontend
```powershell
cd mobile
npx expo start --web   # or npx expo start for Android/iOS Expo Go
```

For physical devices on LAN, tap **API Server** on the sign-in screen (or set `EXPO_PUBLIC_API_URL=http://<LAN_IP>:8080`).

## Verification Commands

- **Java Backend Unit + Integration + Concurrency + WebSocket Tests:**
  ```powershell
  cd backend
  .\gradlew.bat test
  ```
- **React Native TypeScript Check:**
  ```powershell
  cd mobile
  npx tsc --noEmit
  ```
- **Multi-Browser Real-Time Playwright E2E:**
  Start backend (`8080`) and Expo Web (`8081`), then run:
  ```powershell
  npx playwright test
  ```

## Security & Reconciliation Guarantees
- **Consent-First Split Increases:** Increasing a split never auto-debits any friend; paid friends transition to `PARTIAL_PENDING` for only the remaining difference.
- **Solvency Gate + Creator PIN Gate:** Reducing or deleting a split calculates exact refund liabilities, blocks execution with exact shortfall details if creator balance is insufficient, verifies creator's BCrypt-hashed 4-digit UPI PIN, and executes all refunds in one ACID transaction.
- **Zero Negative Balance & Idempotency:** Enforced via DB `CHECK (balance >= 0)` constraints, deterministic ascending `SELECT ... FOR UPDATE` row locking, and atomic `(user_id, endpoint, idempotency_key)` uniqueness tracking.
