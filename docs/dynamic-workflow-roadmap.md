# Alt Talep Orkestrasyonu Yol Haritası

Bu dosya, ticket akışında dinamik workflow merkezli yaklaşımdan çıkılıp ana talep + alt talep orkestrasyonu modeline geçiş planını ve uygulanan adımları özetler.

## Hedef Akis

1. Kullanıcı bir ana talep açar.
2. Talep sorumlu birime düşer.
3. Sorumlu birim gerekirse `Alt talep oluştur` aksiyonu ile başka birimlere iş parçası gönderir.
4. Her alt talep kendi biriminde normal ticket gibi sahiplenilir, notlanır, işleme alınır ve kapatılır.
5. Ana talep, alt talepler açıkken `diğer birimlerden bilgi bekleniyor` aşamasına geçer.
6. Tüm alt talepler tamamlanınca ana talep ilk sorumlu birimin aktif iş akımına geri döner.
7. Son operasyon ve kapanış ana talep üzerinden tamamlanır.

## Temel Ilkeler

- `Ticket` ana kayıt olarak korunur.
- Alt talepler ayrı `Ticket` kayıtları olarak oluşur.
- `parentTicket / childTickets` ilişkisi koordinasyon omurgasıdır.
- Alt talep, o birim için özel açıklama ile açılır; ortak not modeli kullanılmaz.
- Ana talep ile alt talepler birbirine karışmaz; her biri kendi durumunu ve geçmişini taşır.
- Ana talep, alt talepler açıkken aktif operasyon yapılamaz durumda tutulur.

## Kodlanan Adimlar

1. Admin tarafında kategori ve akış yönetimi sadeleştirildi; dinamik workflow editor yüzeyi geri çekildi.
2. `Talebi birimlere ilet` yüzeyi checkbox listesinden çıkarılıp `Alt talep oluştur` akışına evrildi.
3. Alt talep oluşturma deneyimi buton + birim seç + açıklama yaz + kaydet + birim ekle + toplu gönder modeliyle yeniden kuruldu.
4. Her alt talep için ayrı açıklama zorunlu hale getirildi.
5. Aynı birime birden fazla alt talep eklenmesi UI ve action tarafında engellendi.
6. Alt talepler oluştuğunda ana talep `WAITING / WAITING_EXTERNAL` durumuna çekiliyor.
7. Ana talep için durum önizlemesine `Diğer birimlerden bilgi bekleniyor` aşaması eklendi.
8. Alt talepler açıkken ana talebin operasyon işlemleri server-side ve UI tarafında bloke edildi.
9. Alt talepler tamamlanınca ana talep tekrar ilgili birimin aktif iş listesine alınacak şekilde senkronizasyon korundu.
10. Durum önizlemesinde tamamlanan adımların animasyonu kaldırıldı; yalnızca aktif aşama hareketli kaldı.

## Davranis Kurallari

- Ana talep alt taleplere bölündüğünde:
  - durum: `WAITING`
  - iş durumu: `WAITING_EXTERNAL`
  - anlam: `Diğer birimlerden bilgi bekleniyor`
- Alt talepler:
  - normal ticket yaşam döngüsünü izler
  - ilgili birimin iş listesine düşer
  - sahiplenme, not, işlem ve kapatma adımlarını bağımsız yürütür
- Ana talep:
  - alt talepler açıkken kapatılamaz
  - alt talepler açıkken aktif işlem yapamaz
  - tüm alt talepler tamamlanınca tekrar aktif işleme döner

## Sonraki Adimlar

1. Alt talep kartlarına hedef termin ve öncelik alanları eklemek.
2. Alt talep satırlarını sonradan düzenleme ve yeniden gönderme akışını eklemek.
3. Ana talep detayında alt talepler için daha güçlü toplu durum özeti ve filtreleme eklemek.
4. Raporlama ekranlarında ana talep / alt talep ilişkisini ayrı kolonlar ve bağımlılık görünümüyle göstermek.
5. Gerekirse alt talepler tamamlanmadan yeni alt talep açma yetkisini kural bazlı hale getirmek.
