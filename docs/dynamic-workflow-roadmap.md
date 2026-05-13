# Alt Talep Orkestrasyonu Yol Haritasi

Bu dosya, ticket akisinda dinamik workflow merkezli yaklasimdan cikilip ana talep + alt talep orkestrasyonu modeline gecis planini ve uygulanan adimlari ozetler.

## Hedef Akis

1. Kullanici bir ana talep acar.
2. Talep sorumlu birime duser.
3. Sorumlu birim gerekirse `Alt talep olustur` aksiyonu ile baska birimlere is parcasi gonderir.
4. Her alt talep kendi biriminde normal ticket gibi sahiplenilir, notlanir, isleme alinir ve kapatilir.
5. Ana talep, alt talepler acikken `diger birimlerden bilgi bekleniyor` asamasina gecer.
6. Tum alt talepler tamamlaninca ana talep ilk sorumlu birimin aktif is akimina geri doner.
7. Son operasyon ve kapanis ana talep uzerinden tamamlanir.

## Temel Ilkeler

- `Ticket` ana kayit olarak korunur.
- Alt talepler ayri `Ticket` kayitlari olarak olusur.
- `parentTicket / childTickets` iliskisi koordinasyon omurgasidir.
- Alt talep, o birim icin ozel aciklama ile acilir; ortak not modeli kullanilmaz.
- Ana talep ile alt talepler birbirine karismaz; her biri kendi durumunu ve gecmisini tasir.
- Ana talep, alt talepler acikken aktif operasyon yapilamaz durumda tutulur.

## Kodlanan Adimlar

1. Admin tarafinda kategori ve akis yonetimi sadeleştirildi; dinamik workflow editor yuzeyi geri cekildi.
2. `Talebi birimlere ilet` yuzeyi checkbox listesinden cikarilip `Alt talep olustur` akisina evrildi.
3. Alt talep olusturma deneyimi buton + birim sec + aciklama yaz + kaydet + birim ekle + toplu gonder modeliyle yeniden kuruldu.
4. Her alt talep icin ayri aciklama zorunlu hale getirildi.
5. Ayni birime birden fazla alt talep eklenmesi UI ve action tarafinda engellendi.
6. Alt talepler olustugunda ana talep `WAITING / WAITING_EXTERNAL` durumuna cekiliyor.
7. Ana talep icin durum onizlemesine `Diger birimlerden bilgi bekleniyor` asamasi eklendi.
8. Alt talepler acikken ana talebin operasyon islemleri server-side ve UI tarafinda bloke edildi.
9. Alt talepler tamamlaninca ana talep tekrar ilgili birimin aktif is listesine alinacak sekilde senkronizasyon korundu.
10. Durum onizlemesinde tamamlanan adimlarin animasyonu kaldirildi; yalnizca aktif asama hareketli kaldı.

## Davranis Kurallari

- Ana talep alt taleplere bolundugunde:
  - durum: `WAITING`
  - is durumu: `WAITING_EXTERNAL`
  - anlam: `Diger birimlerden bilgi bekleniyor`
- Alt talepler:
  - normal ticket yaşam dongusunu izler
  - ilgili birimin is listesine duser
  - sahiplenme, not, islem ve kapatma adimlarini bagimsiz yurutur
- Ana talep:
  - alt talepler acikken kapatilamaz
  - alt talepler acikken aktif islem yapamaz
  - tum alt talepler tamamlaninca tekrar aktif isleme doner

## Sonraki Adimlar

1. Alt talep kartlarina hedef termin ve oncelik alanlari eklemek.
2. Alt talep satirlarini sonradan duzenleme ve yeniden gonderme akisini eklemek.
3. Ana talep detayinda alt talepler icin daha guclu toplu durum ozeti ve filtreleme eklemek.
4. Raporlama ekranlarinda ana talep / alt talep iliskisini ayri kolonlar ve bagimlilik gorunumuyle gostermek.
5. Gerekirse alt talepler tamamlanmadan yeni alt talep acma yetkisini kural bazli hale getirmek.
