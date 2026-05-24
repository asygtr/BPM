## IT Ticket Platform

TR: Bu proje Docker tabanli bir IT hizmet yonetimi altyapisi olarak gelistirilmektedir. Uygulama Docker icinde calisacak sekilde hazirdir.

EN: This project is being rebuilt as a Docker-based IT service management foundation. The application is ready to run inside Docker.

## Teknoloji Yigini / Current Stack

- Next.js 16
- PostgreSQL
- Prisma
- Docker Compose

## Docker Ile Hizli Baslangic / Quick Start With Docker

TR: Bu komutu depo kokunden calistirin:

EN: Run this command from the repository root:

```bash
docker compose up --build
```

TR: `docker-compose.yml` dosyasi dogrudan bu deponun kokundedir. GitHub'dan klonlanan klasorun icinde bu komutu calistirin.

EN: The `docker-compose.yml` file lives directly in this repository root. Run the command inside the cloned GitHub repository folder.

## Servisler / Services

- `app`: `http://localhost:2000`
- `postgres`: `localhost:5432`

TR: Veritabani portu host tarafinda `127.0.0.1:5432` olarak acilmistir. Yani PostgreSQL varsayilan olarak sadece ayni makineden erisilir.

EN: The database is exposed as `127.0.0.1:5432` on the host, which means PostgreSQL is only reachable from the same machine by default.

## Yerel Ag Erisimi / Local Network Access

TR: Baska bir cihazdan uygulamayi acmak icin sunucu IP adresini kullanin:

EN: To open the application from another device on the local network, use the host machine IP:

```text
http://<server-ip>:2000
```

TR: Docker kurulumu uygulamayi `0.0.0.0` uzerinde ayaga kaldirir. Kimlik dogrulama da sabit bir LAN IP yerine gelen istegin host bilgisini kullanir. Bu sayede makinenin yerel IP adresi degisse bile istemciler guncel IP ile erismeye devam edebilir.

EN: The Docker setup binds the production server to `0.0.0.0`. Authentication uses the incoming request host instead of a hardcoded LAN IP. This allows the app to keep working even if the machine LAN IP changes, as long as clients use the current IP address.

## Docker Icinde Calisma Akisi / What Runs Inside Docker

TR: Uygulama container'i baslarken su adimlari otomatik calistirir:

EN: When the application container starts, it automatically runs:

1. `npm run db:generate`
2. `npm run db:push`
3. `npm run db:seed`
4. `npm run build`
5. `HOSTNAME=0.0.0.0 PORT=3000 node .next/standalone/server.js`

TR: Yani proje Docker icinde veritabani semasini olusturur, seed verisini yukler, build alir ve production server olarak ayağa kalkar.

EN: In other words, the Docker container prepares the Prisma client, applies the database schema, seeds initial data, builds the app, and starts the production server.

## Docker Icin Gerekli Dosyalar / Docker Files

- Compose file: `./docker-compose.yml`
- App Dockerfile: `./Dockerfile`
- Docker env file: `./.env.docker`

## Yerel Gelistirme Komutlari / Local Development Commands

TR: `iticket-app` klasoru icinde:

EN: Inside the `iticket-app` folder:

```bash
npm install
npm run db:generate
npm run db:push
npm run db:seed
npm run dev
```

## Oturum Suresi Ayari / Session Duration Settings

TR: Oturum suresi artik admin panelindeki `Uygulama ayarlari` ekranindan yonetilebilir.

EN: Session duration can now be managed from the `Application settings` area in the admin panel.

- `Oturum suresi (dakika)`: kullanicinin toplam aktif oturum omru
- `Yenileme araligi (dakika)`: kullanici aktifken token yenileme araligi

TR: Veritabani semasi eskiyse once asagidaki guncellemeyi uygulayin:

EN: If your database schema is older, apply the following update first:

```bash
npm run db:push
```

TR: Docker veya veritabani erisimi gecici olarak yoksa, manuel SQL dosyasi da kullanilabilir:

EN: If Docker or direct database access is temporarily unavailable, you can also use the manual SQL file:

```text
prisma/manual/2026-05-23-add-session-settings.sql
```

## Network Share Build Notu / Network Share Build Note

TR: Proje bir Windows ag paylasimi uzerinden calisiyorsa `next build` sirasinda native `swc` veya `lightningcss` modulleri `Access is denied` hatasi verebilir.

EN: If the project is running from a Windows network share, `next build` may fail with `Access is denied` when loading native `swc` or `lightningcss` binaries.

TR: Bu durumda onerilen yaklasimlardan biri:

EN: In that case, use one of these approaches:

1. Projeyi yerel bir diske alip orada build almak
2. Docker icinde build almak
3. Gerekirse `npm run build:webpack` ile Webpack denemek

## Ortam Dosyalari / Environment Files

- `.env.local`: yerel host gelistirme / local host development
- `.env.docker`: Docker gelistirme / Docker development

## E-Posta Bildirimleri / Email Notifications

TR: Talep olusturma sirasinda, kayit o anda kime atandiysa ona basit bir bildirim e-postasi gonderilebilir.

EN: Ticket creation can send a simple notification email to the currently assigned user.

TR: Bu degiskenleri `.env.local` veya `.env.docker` icinde tanimlayin:

EN: Set these variables in `.env.local` or `.env.docker`:

```env
SMTP_HOST="smtp.company.local"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="noreply@company.local"
SMTP_PASS="your-password"
MAIL_FROM="IT Ticket <noreply@company.local>"
```

TR: Bu alanlar bos birakilirsa uygulama mail gonderimini atlar ve normal sekilde calismaya devam eder.

EN: If these values are empty, the app skips email sending and continues normally.

## Kimlik Dogrulama / Authentication

TR: Mevcut uygulama NextAuth credentials akisini kullanir.

EN: The current app uses the built-in NextAuth credentials flow.

### Docker Ag Notlari / Docker Network Notes

- TR: `.env.docker` icinde `NEXTAUTH_URL` degiskenini belirli bir LAN IP adresine sabitlemeyin.
  EN: Do not hardcode `NEXTAUTH_URL` to a specific LAN IP in `.env.docker`.
- TR: Container gelen istegin host bilgisinden aktif adresi cikarmalidir.
  EN: The container should infer the active host from the incoming request.
- TR: Agdaki diger cihazlar yine de baglanamiyorsa host makinede `2000` portu icin firewall kontrolu yapin.
  EN: If another device on the network still cannot connect, check the host machine firewall for port `2000`.

## Urun Yonelimi / Current Product Direction

- Docker-first development
- PostgreSQL-backed dashboard
- Prisma data model for departments, users, tickets, priorities, and statuses
- bootstrap setup for required system definitions and the initial admin account

## Surum Takibi / Release Tracking

- Application version: `package.json`
- User-facing release label: generated from app version or `NEXT_PUBLIC_RELEASE_LABEL`
- Change history: [CHANGELOG.md](./CHANGELOG.md)

## Surumleme Politikasi / Versioning Policy

TR: Bu proje, katkida bulunan herkesin gorebilecegi acik bir surumleme kurali izlemelidir.

EN: This project must follow a release rule that is visible to every contributor.

- Until the product is considered stable, the application stays in `beta` and uses `0.x.y` versions.
- `PATCH` (`0.1.1`) is increased for bug fixes, text corrections, small UI updates, and low-risk maintenance work.
- `MINOR` (`0.2.0`) is increased for new features, meaningful workflow changes, new screens, and notable behavior changes.
- `MAJOR` (`1.0.0`) is used only when the product is considered stable, the main workflows are settled, and no frequent breaking behavior changes are expected.
- Every user-visible change should be added to `CHANGELOG.md` under `Unreleased` before release.
- When a release is made, `Unreleased` entries should be moved under the new version heading and `package.json` version must be updated in the same change.

## Ne Zaman Versiyon Artirilmali / When To Bump The Version

TR: Depoyu okuyan herkes, asagidaki kosullardan en az biri olustugunda surumun artirilmasi gerektigini varsaymalidir.

EN: Anyone reading this repository should assume the version must be increased when at least one of these happens:

- A user-facing feature is added, removed, or meaningfully changed
- A workflow, approval step, routing rule, or operational behavior changes
- A bug is fixed in a way users, operators, or admins will notice
- Security-sensitive behavior is updated
- UI text, layout, interaction, or accessibility changes in a release-worthy way

TR: Kullanici veya operasyon acisindan onemli degisiklikler ayni surum altinda uzun sure birakilmamalidir. Urun anlamli bicimde degistiyse versiyonu artirin ve `CHANGELOG.md` icine yazin.

EN: Do not leave important code changes under the same version for long periods. If the product changed in a way that matters to users or operations, increase the version and record it in `CHANGELOG.md`.

## Sonraki Planlanan Ozellikler / Next Planned Features

- ticket creation flow
- asset and device inventory
- SLA automation
- reporting and executive dashboards
