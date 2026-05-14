# Changelog

Bu dosya, uygulamadaki kullanıcıyı etkileyen önemli değişiklikleri sürüm bazında takip etmek için tutulur.

Biçim:
- `Added`: yeni özellikler
- `Changed`: mevcut davranışta önemli değişiklikler
- `Fixed`: hata düzeltmeleri
- `Security`: güvenlik iyileştirmeleri

## [Unreleased]

## [0.2.0] - 2026-05-14

### Changed
- Uygulama yazı tipi `Roboto` olarak güncellendi.
- Header aksiyon butonları, imleç üzerine gelince kendi gövdesi genişleyip etiketi gösterecek şekilde yeniden düzenlendi.
- Sidebar ve üst gezinme alanındaki hizalama ve görsel tutarlılık iyileştirildi.
- Geçiş ve mikro etkileşim animasyonları daha hafif ve akıcı hale getirildi.

### Fixed
- `İş merkezi` sayfasının sidebar üzerinde aktif görünmemesine neden olan seçili durum sorunu giderildi.
- Görünür alanlardaki Türkçe karakter bozulmaları temizlendi.
- Yönetim tarafındaki `Preset güncellendi` mesajı düzeltildi.

## [0.1.0] - 2026-05-14

### Added
- Next.js, Prisma ve PostgreSQL tabanlı temel uygulama iskeleti kuruldu.
- Kimlik doğrulama, talep oluşturma, gelen kayıtlar, açılan kayıtlar, raporlar, yönetim ve nizamiye ekranları oluşturuldu.
- Kategori, akış, kullanıcı, departman ve işlem tipi yönetimi için yönetim panelleri eklendi.
- Alt talep orkestrasyonu yaklaşımı için temel akış ve operasyon zemini oluşturuldu.

### Changed
- Dinamik workflow merkezli yaklaşım sadeleştirilerek ana talep ve alt talep koordinasyonu odağa alındı.

### Fixed
- Başlangıç referans tanımları ve ilk yönetici hesabı için bootstrap kurulum düzeni netleştirildi.
