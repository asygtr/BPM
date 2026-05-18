# Yük Testi

Bu proje için temel HTTP yük testi aracı:

```powershell
npm run load:test
```

Script dosyası:

`scripts/load-test.mjs`

## Desteklenen Senaryolar

- `health`
- `search`
- `dashboard`
- `mixed`

Varsayılan senaryo: `mixed`

## PowerShell Örnekleri

500 eşzamanlı kullanıcı, dashboard ağırlıklı:

```powershell
$env:LOAD_TEST_BASE_URL="http://localhost:3000"
$env:LOAD_TEST_SCENARIO="dashboard"
$env:LOAD_TEST_CONCURRENCY="500"
$env:LOAD_TEST_DURATION_SECONDS="60"
$env:LOAD_TEST_COOKIE="next-auth.session-token=BURAYA_COOKIE"
npm run load:test
```

500 eşzamanlı kullanıcı, arama yoğunluğu:

```powershell
$env:LOAD_TEST_BASE_URL="http://localhost:3000"
$env:LOAD_TEST_SCENARIO="search"
$env:LOAD_TEST_CONCURRENCY="500"
$env:LOAD_TEST_DURATION_SECONDS="60"
$env:LOAD_TEST_COOKIE="next-auth.session-token=BURAYA_COOKIE"
npm run load:test
```

Özel hedef listesiyle test:

```powershell
$env:LOAD_TEST_BASE_URL="http://localhost:3000"
$env:LOAD_TEST_CONCURRENCY="300"
$env:LOAD_TEST_DURATION_SECONDS="45"
$env:LOAD_TEST_COOKIE="next-auth.session-token=BURAYA_COOKIE"
$env:LOAD_TEST_TARGETS="/,/tickets,/incoming-tickets,/api/search/global?q=yazici"
npm run load:test
```

## Cookie Nasıl Alınır

1. Uygulamaya tarayıcıdan giriş yapın.
2. Tarayıcı geliştirici araçlarını açın.
3. `Application` veya `Storage` bölümüne gidin.
4. `Cookies` altında uygulama domainini seçin.
5. `next-auth.session-token` veya benzeri oturum cookie değerini alın.
6. `LOAD_TEST_COOKIE` içine `anahtar=deger` biçiminde yapıştırın.

## Çıktıda Neye Bakılır

- `successRate`
- `requestsPerSecond`
- `p95Ms`
- `p99Ms`
- `perPath`
- `sampleErrors`

## Başlangıç Eşiği

Kurumsal kullanım için ilk pratik hedef:

- `successRate >= 99%`
- `p95 < 1500ms`
- `p99 < 3000ms`
- hata veren endpoint olmaması

## Not

Bu test aracı şu an ağırlıklı olarak sayfa ve API yükünü ölçer. Server action tabanlı yazma akışları için bir sonraki aşamada ayrı senaryo sürücüsü eklenmelidir.
