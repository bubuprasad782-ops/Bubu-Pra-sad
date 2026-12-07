# VYGRAM — Deployment, Testing & Mobile (Android APK/AAB & iOS) Guide

## 1. Architecture Summary
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (mobile-first responsive + desktop rail)
- **Backend**: Express + WebSockets (`ws`) on Node.js (`server.ts`)
- **Database**: Embedded relational SQLite (`node:sqlite` in `data/vygram.sqlite`) for instant zero-config local/cloud execution, with full PostgreSQL schema in `docs/POSTGRES_SCHEMA.sql`.
- **Media Storage**: Multipart file uploads via `multer` to `/uploads` (photos, videos, voice recordings).

## 2. Running & Testing Locally
```bash
npm install
npm run lint
npm run build
npm run dev
```

## 3. Android APK / AAB Packaging (Capacitor)
1. Build the production web bundle:
   ```bash
   npm run build
   ```
2. Add Capacitor Android platform and sync:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android
   npx cap add android
   npx cap sync android
   ```
3. Build signed APK or Play Store AAB:
   ```bash
   cd android
   ./gradlew assembleRelease   # Outputs app-release.apk
   ./gradlew bundleRelease     # Outputs app-release.aab for Google Play
   ```

## 4. iOS IPA / App Store Build (Xcode + Capacitor)
1. Sync iOS project:
   ```bash
   npm install @capacitor/ios
   npx cap add ios
   npx cap sync ios
   npx cap open ios
   ```
2. In Xcode, select signing team (`app.vygram.mobile`), enable Camera, Microphone, and Push Notifications capabilities, then choose **Product -> Archive** to export the `.ipa` for TestFlight or App Store Connect.
