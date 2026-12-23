# Cloudflare Workers дээр байрлуулах

Чат, вэб интерфэйс болон Messenger webhook нэг Worker-д байрлана. OpenAI Sites болон ChatGPT/OpenAI API шаардлагагүй. Cloudflare-ийн үнэгүй төлөвлөгөөний хүсэлт, CPU, Durable Object storage/operations-ийн хязгаар үйлчилнэ; нөхцөл өөрчлөгдөж болох тул нийтлэх үед dashboard дээр шалга. Төлбөртэй төлөвлөгөөнд автоматаар шилжихгүй.

## 1. Бэлдэх ба локал шалгах

Node.js 22+ ашиглана. Репозиторийн root буюу package.json байгаа хавтаст:

```sh
npm ci
npm test
npm run build:worker
npm run test:worker-runtime
```

Build нь deploy хийхгүй. Runtime шалгалт нь бодит workerd, SQLite Durable Object болон alarm, static assets, HMAC, цэсний түүх, давхардал, rate limit-ийг локал шалгана; Meta-ийн илгээх API-г mock ашиглаж орлоно.

Хөгжүүлэхэд:

```sh
npm run dev:worker
```

8787 порт ашиглана. `.dev.vars.example`-ийн заавраар локал `.dev.vars` тохируулна; бодит утгыг Git-д бүү оруул. `.env` нь хуучин Node серверт ашиглагддаг бөгөөд Workers-д автоматаар дамжихгүй.

Managed Cloud орчинд home хавтас бичих эрхгүй бол:

```sh
npm --cache /workspace/.npm-cache ci
XDG_CONFIG_HOME=/workspace/.cloudflare-config WRANGLER_SEND_METRICS=false npm run build:worker
```

Proxy болон TLS тохиргоог өөрчлөхгүй. Cloudflare API-г орчны network policy зөвшөөрсөн байх хэрэгтэй.

## 2. Cloudflare-д нэвтрэх

Өөрийн компьютерт:

```sh
npx wrangler login
npx wrangler whoami
```

Нэвтрэхдээ өөрийн бүртгэлийг браузерт баталгаажуулна. Cloud орчноос deploy хийлгэх бол Cloudflare dashboard-ийн API Tokens хэсэгт зөвхөн хэрэгтэй account-д зориулсан **Edit Cloudflare Workers** template-тай token үүсгэж, `CLOUDFLARE_API_TOKEN`-ийг environment-ийн нууц тохиргоонд, account ID-г `CLOUDFLARE_ACCOUNT_ID`-д оруулна. Токеныг чат/Git/скриншотод хуваалцахгүй. Энэ нь ChatGPT/OpenAI токен биш.

Энэ орчинд `api.cloudflare.com` хандалт CONNECT 403-аар хаагдаж, `wrangler whoami` нэвтрээгүй гэж буцаасан. Cloudflare token/account ID болон API хандалт тохируулагдсаны дараа дахин шалгаж нийтэлнэ. Одоогоор public URL үүсээгүй.

## 3. Worker нийтлэх

```sh
npm run deploy:worker
```

`wrangler.jsonc` нь `chatbot-chimgee` нэр, assets, rate-limit binding, SQLite Durable Object-ийн v1 migration-ийг тодорхойлно. Cloudflare хаягийн дэд домэйнээ эхний удаа сонгох шаардлага гарч болно. CLI-ийн **бодитоор буцаасан** HTTPS хаягийг ашиглана; таамаглаж URL үүсгэхгүй.

Secrets байхгүй эхний deploy үед вэб чат ажиллана, Messenger webhook баталгаажуулах/хариулахад шаардлагатай тохиргоог нэхнэ.

## 4. Meta-ийн нууц утгууд

Дараах команд бүр нууц утгыг interactively асууна:

```sh
npx wrangler secret put META_VERIFY_TOKEN
npx wrangler secret put META_APP_SECRET
npx wrangler secret put META_PAGE_ACCESS_TOKEN
```

- `META_VERIFY_TOKEN`: өөрөө үүсгэсэн урт, санамсаргүй утга; Meta webhook-ийн Verify token-той ижил.
- `META_APP_SECRET`: Meta App-ийн жинхэнэ secret. HMAC тооцох тул Worker Secret-д raw утга байх ёстой; outbound proxy placeholder байж болохгүй.
- `META_PAGE_ACCESS_TOKEN`: Chimeg Fashion Page-ийн шаардлагатай эрхтэй token.

Cloud environment-ийн variables/secrets нь Workers Secrets-д өөрөө очихгүй. Worker-д шууд дээрх командаар эсвэл Cloudflare dashboard-ийн Worker → Settings → Variables and Secrets хэсэгт тохируулна. Нууц утгыг `wrangler.jsonc`, source эсвэл deploy ZIP-д оруулахгүй.

## 5. Meta webhook

Meta App ID: `1149248517685222`. Messenger API Settings → Configure webhooks:

- Callback URL: CLI-ээс гарсан Worker HTTPS хаягийн араас `/webhook`.
- Verify token: Worker Secret-д тохируулсан ижил утга.

Verify and save хийсний дараа Chimeg Fashion Page-ийг холбоод `messages` event-д subscribe хийнэ. Туршигч/админ account-аар “utas hed wee”, “Цэс”, дараа нь цэсний товчоо сонгон шалга. Энэ шалгалт болон Meta-ийн бодит reply ирсэн тохиолдолд л холболт ажилласан гэж үзнэ. Нийт хэрэглэгчдэд Meta-ийн шаардсан permissions/review/Live тохиргоог гүйцээнэ.

## Өгөгдөл нэмэх, шинэчлэх

1. `data/store.json`: нэр, танилцуулга, утас, хаяг, цаг, баталгаажсан бүтээгдэхүүн/үнэ.
2. `data/shop.js`, `data/tailoring.js`, `data/styles.js`: худалдаа, оёдол, загварын асуулт/тайлбар.
3. `data/language-variants.js`: кирилл/латин болон ярианы хувилбар.
4. `data/knowledge.js`: ерөнхий сэдэв.

Шинэчлээд `npm test`, `npm run build:worker`, `npm run test:worker-runtime`, дараа нь `npm run deploy:worker` ажиллуул. Адил Worker нэртэй deploy нь тохиргооноос хамаарч одоогийн хаягаар шинэ код гаргана. Зассан файл өөрөө нийтлэгддэггүй. Durable Object-ийн migration tag болон binding нэрийг өгөгдөл хадгалах зорилгогүйгээр бүү соль.

## Постын комментод хариулах

`comments.js` нь Page-ийн өөрийн постод ирсэн шинэ комментод нээлттэй хариулна. Утас, хаяг, цаг, захиалга зэрэг баримттай асуултад шууд хариулж, үнийн асуултад коммент эсвэл пост дахь цорын ганц барааны кодоор үнийг олно. Бараа тодорхойгүй эсвэл хувийн мэдээлэл хэрэгтэй бол `m.me` холбоос өгнө. Магтаал, найзаа tag хийсэн, гомдол, хувийн захиалга, ойлгоогүй комментод дуугүй үлдэнэ.

Нэг комментод нэг л хариулт; нэг хүнд нэг пост дээр өдөрт 3, Page даяар цагт 30 хүртэл. Сүлжээний үр дүн тодорхойгүй бол давхар бичихгүйн тулд дахин оролдохгүй.

Ажиллуулахад Meta талд:

1. App `1149248517685222` (chimegee chatbot)-ийн Webhooks → Page хэсэгт `feed` талбарыг subscribe хийнэ. App солигдвол `connection-check.js` дахь ID-г бас солино.
2. Page token-д `pages_manage_engagement`, `pages_read_user_content`, `pages_read_engagement`, `pages_manage_metadata` эрх нэмж, шинэ token-ийг `META_PAGE_ACCESS_TOKEN` secret-д солино. `pages_messaging` эрхийг хасаж болохгүй.
3. Page-ийг App-д холбосон тохиргоонд `messages`-ийн хажуугаар `feed` сонгоно.

Шалгах: `/connection-check` → `comments.feedSubscribed: true`, `missingPermissions: []` (`null` бол шалгаж чадаагүй). Үүнд App түвшний `feed` subscription болон App Review ордоггүй. `/comments-status` нь ирсэн, хариулсан, дуугүй үлдсэн, амжилтгүй болсон тоог текст, ID-гүй харуулна. Алгассан event бүрийн шалтгаан Worker log-ийн `comment_skipped` мөрөнд гарна (жишээ нь `no_author`: Meta бичсэн хүнийг ирүүлээгүй, `own_page`: Page-ийн нэрээр бичсэн, `not_new_comment`: reaction, засвар г.м.). Meta 368 кодоор (түр хориг) татгалзвал бот 1, 2, 4, дараа нь 6 цаг коммент бичихээ түр зогсооно (`pausedUntil`, `paused`); нарийн шалтгаан нь `lastFailure.metaSubcode` болон Worker log-ийн `reply_failed` мөрийн `title`-д байна. Унтраах бол `feed` subscription-ийг авна.

## Хадгалалт, хязгаарлалт

- Page/sender бүр SQLite-backed Durable Object-той. Мессежийг хадгалж alarm товлосны дараа webhook 200 буцаана.
- Нэг session-д 100 хүртэл хүлээгдэж буй ажил; мессежийн ID-г 24 цаг шүүнэ. Session history 30 минут идэвхгүй үед цэвэрлэгдэнэ.
- Амжилтгүй илгээлтийг нийт 4 удаа оролдоно. Бүрмөсөн амжилтгүй ажилд generic error log гаргана; token/message text-ийг логт бичихгүй. Үйл ажиллагааны monitoring шаардлагатай.
- Chunk илгээсэн даруй явцыг хадгална. Гэхдээ Meta хүлээн авсны дараа сүлжээ тасрах зэрэг тодорхойгүй үр дүнд дахин илгээсэн reply давхцах эрсдэл бий; exactly-once delivery баталгаагүй.
- Вэб чат IP бүрд 20 хүсэлт/60 секунд гэсэн Cloudflare rate-limit binding ашиглана. Энэ нь дэлхийн бүх байршлын хатуу нийлбэр quota биш.
- Хэрэглэгчийн мессеж/чатын түүх Cloudflare хадгалалт, Meta-гаар дамжина. Privacy policy, data deletion болон Meta-ийн шаардлага, хадгалалтын бодлогыг нийтэд ашиглахаас өмнө тохируул.
- Дэлгүүрийн үнэ/үлдэгдэл, захиалга/төлбөрийн бодит системтэй холбогдоогүй. Үйлчилгээ, бэлэн байдал, хугацааг баталгаагүйгээр амлахгүй.

## App Review-ийн нийтэд нээлттэй хуудсууд

GitHub-ийн main шинэчлэгдээд Cloudflare build амжилттай дууссаны дараа дараах хаягуудыг нээж шалгана:

- Privacy policy URL: https://chatbot-chimgee.anarbayr444.workers.dev/privacy.html
- User data deletion instructions URL: https://chatbot-chimgee.anarbayr444.workers.dev/data-deletion.html

Эдгээр хуудсыг нэвтрэлтгүйгээр авах боломжтой. App settings → Basic хэсэгт өөрийн 1024×1024 App icon, бодит үйл ажиллагаанд тохирох Category-ийг мөн бөглөнө. Бодлого нийтэлсэн нь Meta-ийн business verification, App Review эсвэл account restriction-ийг автоматаар шийдэхгүй.

2026-11-30-нд хэрэглэгчийн өгсөн Cloudflare build log нь дээрх workers.dev хаягт deploy амжилттай болсон гэж мэдээлсэн. Эндээс уг хаягийг шалгах оролдлогыг орчны network policy хаасан тул шинэ build болон хуудсууд нийтэд нээгдсэнийг браузерт дахин шалгана.

## Messenger хариу өгөхгүй үед оношлох

Одоогийн `/health` нь `release: shop-conversation-v3` болон `checks` нэртэй нууц утгагүй boolean талбаруудтай. Энэ release харагдахгүй бол GitHub-ийн шинэ commit-ийг Cloudflare хараахан deploy хийгээгүй байж болно.

- `verifyToken`, `appSecret`, `pageAccessToken`: Workers Secrets байгаа эсэх.
- `messageSessions`: Durable Object binding.
- `rateLimiter`, `assets`: вэб чатны binding-ууд.

`true` нь зөвхөн байгааг илтгэнэ, токен хүчинтэй эсвэл Page subscribe болсон гэдгийг батлахгүй.

Cloudflare → Observability → Logs-ийг нээгээд App-ийн админ хаягаар Page рүү нэг шинэ мессеж илгээнэ. Шинэ хувилбар зөвхөн аюулгүй, бүтэцтэй үйл явдлыг бүртгэнэ; хэрэглэгчийн асуулт, Page/sender ID, token, App Secret, provider-ийн raw body-г логт оруулахгүй. Invocation logs-ийг унтрааж, query string redaction идэвхжүүлсэн.

- `webhook_received` огт байхгүй: зөв Meta App/Page, callback баталгаажсан эсэх, `messages` subscription, App-ийн тестийн эрх, Meta delivery/routing-ийг шалга. Manychat салсан гэдгийг урьдчилан таамаглахгүй.
- `webhook_signature_rejected`: зөв App-ийн App Secret тавьсан эсэхийг шалга. Гарын үсгийн шалгалтыг унтраахгүй.
- `messenger_not_configured`: health checks-ийн дутуу secret/binding-ийг бөглө.
- `standby_events_received`: өөр app яриаг удирдаж байж болно. Page-ийн Conversation routing/Business Integrations дахь Manychat болон шинэ App-ийн эрхийг шалга; standby мессежид дур мэдэн takeover хийж хариулахгүй.
- `enqueue_failed`: Durable Object эсвэл queue-ийн runtime алдаа.
- `reply_attempt_failed`: `httpStatus`, `metaCode`, `metaSubcode`-ийг шалга. Жишээ нь Meta code 190 нь токены асуудал; 10/200 нь permission/App access-тэй холбоотой байж болно. Зөвхөн кодыг хараад бүх шалтгааныг нэг утгаар тайлбарлахгүй.
- `reply_sent`: Graph API мессеж илгээх хүсэлтийг амжилттай хүлээн авсан. Хэрэглэгч яг харсны баталгаа биш.

Идэвхгүй session-ийн 30 минутын cleanup alarm нь шинэ мессежийг саатуулах алдааг зассан. Одоо хоосон дараалалд шинэ ажил ирвэл 25ms дараах боловсруулалт товлож, харин хүлээгдэж буй retry-ийн backoff-ийг хэвээр үлдээнэ. Идэвхгүй үеийн дараах мессеж болон SQLite storage/runtime alarm-ийг regression шалгалтаар баталсан.

## Recovery v2: шууд боловсруулалт, нууц утгагүй Meta шалгалт

`/health` дээр `release: messenger-recovery-v2` харагдана. Мессежийг SQLite-д бүртгэж, durable alarm товлосны дараа Durable Object-ийн `waitUntil`-аар шууд боловсруулалт эхлүүлнэ. Нэг session-ийн давхцсан alarm/background task нэг л боловсруулалтын promise ашиглаж давхар илгээхээс сэргийлнэ. Alarm нь процесс солигдох, дахин оролдох үед нөөц механизм хэвээр байна. Job-ийн `nextAttemptAt` нь retry-ийн хугацааг шинэ мессежээр алгасуулахгүй.

Нэмэлт лог:

- `message_enqueued`: шинэ ажил уу, давхардсан event үү гэдгийг `queueStatus` харуулна.
- `processing_started`: дарааллын боловсруулалт эхэлсэн.
- `retry_waiting`: дараагийн retry-ийн хугацааг хүлээж байна.
- `queue_processing_failed`: provider рүү очихоос өмнөх storage/runtime алдаа; нууц/raw error message логт байхгүй.

Нийтлэгдсэний дараа дараахыг браузерт нээж болно:

https://chatbot-chimgee.anarbayr444.workers.dev/connection-check

Энэ нь rate limit-тэй, зөвхөн унших шалгалт. Сервер дээр хадгалагдсан App Secret-ээр Page Token-ийн `appsecret_proof` HMAC үүсгэж Graph API-ийн `/me?fields=id`-г асууна. Token, proof, provider-ийн raw error text, бодит ID/нэрийг browser-т буцаахгүй, логт бичихгүй.

- `meta.credentials: accepted`: Meta энэ credential pair-ийг унших хүсэлтэд зөвшөөрсөн.
- `meta.pageMatches: true`: авсан ID нь хэрэглэгчийн Meta Setup зураг дахь Chimeg fashion Page ID `100228752830527`-той таарсан.
- `pageMatches: false`: өөр Page/User Token байж болно; бодит ID-г хариунд ил гаргахгүй.
- `credentials: rejected`: `httpStatus`, `metaCode`, `metaSubcode`-оор нягтал. Зөвхөн error code-оор Meta-ийн бүх шалтгааныг батлахгүй.
- `missing`, `network_error`, `invalid_graph_version`, `invalid_provider_response`: дутуу тохиргоо эсвэл холболтын асуудлыг тусад нь ялгана.

`accepted` ба `pageMatches: true` нь `pages_messaging` permission, webhook subscription, conversation routing, App Review эсвэл хэрэглэгч бодит хариу авсны баталгаа биш. Эцсийн баталгаа нь App-ийн админ/зөвшөөрөгдсөн тестийн хэрэглэгчээс шинэ мессеж илгээж Page-ээс reply хүлээн авах юм.

## Дэлгүүрийн харилцааны шинэчлэл — shop-conversation-v3

80 худалдааны сэдэв идэвхтэй; 128 ерөнхий сэдэв устгалгүй түр хаалттай. Бүх 80 сэдвийн найруулгыг `data/customer-replies.js`-д засна. Албан ёсны вэбсайт `data/store.json` дахь `website`: https://chimegee.mn/. Ердийн хариулт цэс, дугаарласан жагсаалт давтахгүй; зөвхөн шаардлагатай үед товч санал болгоно. Контекстийн `choices`, `topicId` metadata-г `conversation.js` шалгаж хадгална. Хүлээгдэж буй хуучин, хараахан илгээгээгүй хариуг шинэ хувилбараар дахин боловсруулна; илгээсэн хэсгийг давтахгүй.

## Харилцаа ба Page постын автомат шинэчлэл — shop-conversation-v4

Мэндчилгээ болон Messenger-ийн эхний хариултад Чимгээ өөрийгөө Chimeg Fashion-ийн ухаалаг автомат туслах гэж танилцуулна. Богино хариу, салах ёс, хувцас сонгох дараагийн асуулт, ажилтантай холбогдох шалтгааныг контекстээр танина. Хаяг: БЗД Зүүн 4 зам, ХАР ХОРУМ ПЛАЗА 3 давхарт 311 тоот.

`data/store.json` дахь `contacts`-д эзэмшигчийн баталгаажуулсан ажилтны мэдээллийг нэмнэ. Жишиг бүтэц: `name`, `role`, `phone`, `areas` (delivery/payment/order/sizing/repair), шаардлагатай бол `note`. Одоогоор ажилтны нэр баталгаажаагүй тул ерөнхий 9912 9016 дугаарыг өгнө; дуудлага хийх, хүн рүү автоматаар шилжүүлэхгүй.

Cloudflare cron `*/15 * * * *` нь Page постыг 15 минут тутам уншина. `pages_read_engagement` зөвшөөрөлтэй, тухайн Page-ийн шинэ access token шаардлагатай. Permission нэмсний дараа Page token-ийг дахин үүсгэж, одоо байгаа `META_PAGE_ACCESS_TOKEN` secret-ийг солино. Graph API зөвшөөрөл татгалзвал `posts-status` дээр sanitized төлөв гарна; эрхийг автоматаар олгохгүй.

Нэг cron ажиллалтаар сүүлийн 50 пост болон хуучин түүхийн дараагийн 50 постыг уншиж, түүхээ аажмаар нөхнө. Нэг объектын сан (`MESSAGE_SESSIONS`, page-post-library) ашиглана; binding/migration нэр өөрчлөгдөөгүй. Текстгүй постыг хариуны эх сурвалж болгохгүй. Зураг, видео, comments болон зураг доторх текстийг танихгүй; гаднын AI үйлчилгээ ашиглахгүй. Нэг постын эхний 20000 тэмдэгтийг хадгалж, хайлтад 10000 хүртэл постыг авч үзнэ. Энэ нь зурагт байгаа бүх мэдээллийг мэддэг, эсвэл API-д харагдахгүй бүх түүхийг бүрэн уншсан гэсэн баталгаа биш.

Постыг огноотой нь эх текстээр өгнө; өнөөдрийн үнэ/үлдэгдлийг батлахгүй. Зөвхөн тохирох мэдээлэл олдвол ашиглана. Постын нийтлэл дээр баталгаагүй хэмжээс, материал, өнгө нэмэхгүй. Синк алдаатай эсвэл 24 цагаас хуучин бол кэшээс хариулахгүй. Хуучин постын үнийг шууд одоогийн үнэ гэж үзэхгүй. Шинэчлэл бүрт сүүлийн постын засварыг авч, бүтэн түүхийн тойрог дуусахад устсан постыг кэшээс авна. Их түүхтэй бол засвар/устгал нөхөгдөхөд хэд хэдэн cron ажиллалт шаардлагатай.

Эхний `/posts-status` эсвэл постын хайлт нь анхны таталтыг background-аар эхлүүлнэ; дараах шинэчлэлийг cron гүйцэтгэнэ. Таталт алдаатай бол дараагийн шалгалтаар минутанд нэгээс олонгүй дахин оролдоно. Оношлох хаяг: https://chatbot-chimgee.anarbayr444.workers.dev/posts-status . `state: ready`, `textPostCount`, `lastSync`, `historyComplete`, `imagesRead: false` талбаруудыг харна. `historyComplete: false` бол хуучин түүх нөхөгдөж байгаа эсвэл хараахан амжилттай уншаагүй байна. Нууц токен, raw provider message энд гарахгүй. Локал Node сервер curated мэдээлэл ашиглана; автомат Page синк Cloudflare дээр ажиллана.

## Сайтын шинэчлэл, товч хариулт — shop-website-v5

`website.js` нь зөвхөн https://chimegee.mn/ болон www.chimegee.mn домэйны нийтэд нээлттэй текстийг уншина. Сайтын тусдаа cron `0 * * * *` нь цаг тутмын эхэнд шинэ болон өөрчлөгдсөн хуудсыг шалгана. `/website-status` эхний таталтыг background-аар эхлүүлж, `state`, `pageCount`, `pendingPageCount`, `coverageComplete`, `failedPageCount`, `scriptOnlyPageCount`, `sampleSources` мэдээллийг өгнө. Нэг удаад 24 хуудас, нэг тойрогт 300 URL, нэг хуудас 1.5 MB, хадгалсан текст 32000 тэмдэгтийн хязгаартай. Бүх хуудас нэг шалгалтаар шинэчлэгдэнэ гэсэн баталгаа биш. Sitemap, same-domain холбоос, robots.txt, redirect-ийн домэйн шалгалттай. Нэвтрэлт, сагс, checkout, admin, зураг, видео татахгүй. JS-ээр л харагдах агуулгыг ажиллуулахгүй; API эсвэл сайтын кодын тусдаа холболт хэрэгтэй.

Сайтын хувийн захиалга, худалдан авагчийн мэдээллийг public crawler уншихгүй. Захиалгын бодит явц, сайт дээр захиалга үүсгэх нь баталгаажуулалттай тусдаа интеграц шаарддаг. Одоогоор энэ репод сайтын захиалгын backend байхгүй.

Худалдааны 80 сэдэв default товч, дэлгэрүүлэх боломжтой сэдэвт `detailOffered` metadata хадгална. Зөвхөн өмнөх асуултын “тийм” эсвэл илэрхий дэлгэрүүлэх хүсэлтээр дэлгэрэнгүй хуулбарыг өгнө. Товч болон дэлгэрэнгүй эхүүд `data/customer-replies.js`-д тусдаа байна. Пост, сайтын эхийг мөн товчилж, зөвшөөрсөн үед эх текстээс дэлгэрүүлнэ. Дутуу факт зохиохгүй. Латин/кирилл, хөнгөн үсгийн алдаа, cm/kg, Хүннү/торгон/нимгэн болон өндөр-жинг ялгана. Өндөр-жингээс баталгаагүй размер амлахгүй.

Дэлгүүрийн эзэн Чимгээ, 9912 9016 нь захиалга/хүргэлт/размер/төлбөр/засварын холбоо барих хүн. `service-flow.js` нь загвар, хувилбар, тоо, нэр, утас, авах хэлбэрийг асууж, хураангуй дээр зөвшөөрөл авна. Зөвхөн signed Messenger event-ээс үүссэн хүсэлтийг durable session-д pending_review төлөвтэй бүртгэнэ. Reference нь вебсайтын захиалгын дугаар биш. Ажилтан баталгаажуулаагүй байхад батлагдсан захиалга гэж хэлэхгүй. Browser чат дахь урсгал мэдээллийг цуглуулж болох боловч хүсэлтээ Messenger-ээр илгээхийг заана; хадгалагдаагүй хүсэлтийг хадгалсан гэж хэлэхгүй. Request records 30 хоногийн хугацаатай; alarm-аар устгана. Page Inbox-д харилцан яриа болон хүсэлтийн хураангуй харагдана.

Ажилтан хүссэн болон хүсэлт баталгаажуулсан Messenger хэрэглэгчийн яриаг хариу илгээсний дараа Meta Page Inbox (target_app_id 263902037430900) руу pass_thread_control хийхээр оролдоно. Meta-ийн тохиргоо/эрхээс шалтгаалан амжилтгүй байж болно. Токен, raw provider body логдохгүй; зөвхөн handover_sent/handover_unavailable, HTTP/numeric Meta code. Амжилтгүй үед ч хэрэглэгчид эзний утас өгөгдөнө; шилжсэн гэж батлахгүй. Standby event-д бот давхар хариулахгүй.

## shop-checkout-v6

[Захиалгын үйлчилгээний заавар](ordering-service.md). `/order`, `/orders-admin`, `/api/orders*`, `/api/staff/orders*` нь одоогийн MESSAGE_SESSIONS namespace-ийн website-orders нэртэй тусдаа объект ашиглана. Шинэ namespace/migration үүсгэхгүй. Захиалгын UI болон admin түлхүүрийг source ZIP-ээс ялгана. Нийтэд зөвхөн key hash байна.

Үнэ, үлдэгдэл, солих/буцаах нөхцөлд бот зөвхөн chimegee.mn-ийн уншсан текстийг ашиглана. Сайт уншигдахгүй эсвэл тохирох мэдээлэл байхгүй бол Facebook пост руу буцаж үнэ хэлэхгүй; тодруулах асуулт эсвэл Чимгээ 9912 9016-тай холбогдох дараагийн алхмыг өгнө. Жишиг/демо агуулгыг баталгаатай нөхцөл гэж үзэхгүй. Facebook текстээс мөнгөн дүн, үлдэгдэл, буцаалтын өгүүлбэрийг хэрэглэгчид гаргахгүй.

Outgoing Messenger мессежид quick_replies огт нэмэхгүй. Вэб чатын доод suggestion strip ч хоосон. Numeric legacy history болон хуучин incoming payload-ийг таних боломж хэвээр; тэдгээрийг шинэ UI-д дугаарласан цэс болгон үзүүлэхгүй. 20 шинэ curated худалдааны зөвлөгөө shopping-advice.js-д бий. Энэ нь Google-с баталж татсан судалгаа биш: орчны Google HTTP хүсэлт CONNECT 403 болсон. Source/provenance-ийг зохиохгүй.

Recommendation flow хэнд зориулж байгаа, зориулалт, төсвийг ээлжээр асууж, өмнөх харилцаанаас мэдэгдсэн зүйлийг ашиглана. Хөнгөн кирилл/латин алдаа, өндөр/жин, Хүннү/торгон/нимгэн гэх мэт хүсэлтийг ялгана. Биеийн хэмжээсгүйгээр яг размер болон бэлэн бараа амлахгүй. Remembered history-д ижил visible reply байвал давтахгүйгээр найруулга/тодруулгыг өөрчилнө; бодит факт хэвээр. Хариулт эхлээд товч; өмнөх дэлгэрүүлэх саналд зөвшөөрсөн үед л дэлгэрүүлнэ.

## shop-photo-followups-v7

Зураг/каталог үзэх intent нь recommendation flow-оос түрүүлж ажиллана. “zurag uzii gewel yaah bilee” гэх мэт хүсэлт өмнөх зөвлөмжийг давтахгүй, chimegee.mn/?view=shop холбоос өгнө. Шинэ асуулт, талархал, мэндчилгээ нь recommendation result-ийг дахин үүсгэхгүй. freshReply нь хуучин угтвар, танилцуулгыг хасаж агуулгыг харьцуулна; ижил хариунд угтвар нэмэх аргыг устгасан. Илгээгдээгүй хуучин queue result version 7-оор шинэчлэгдэнэ; илгээсэн chunk-ийг давтахгүй.

## shop-image-context-v8

Эхний асуултад “Сайн байна уу! 😊” + яг асуултын хариуг нэг Messenger text болгон илгээнэ. Урт танилцуулга нэмж илгээхгүй. `greeted` boolean нь тухайн sender-ийн Durable Object-д амжилттай илгээлтийн дараа хадгалагдана; 30 минутын history цэвэрлэгдэхэд дахин автоматаар мэндлэхгүй. Энэ нь энэ хувилбараас хойш ажигласан харилцагчдад үйлчилнэ. Node preview marker нь процессийн санах ойд байна. “Hayg/Hyg/Hyag” хаяг асуусан хувилбаруудыг танина.

Image-only event-ийг 4 секунд хүртэл хүлээж, залгаа асуулт ирвэл зургийн тусдаа тайлбар илгээхгүй. Олон залгаа зураг нэг контексттэй, дараах “Une/Үнэ/Бэлэн үү” нь түүнтэй холбогдоно. Зургийн контекст 30 минутын TTL-тэй, raw signed media URL бус canonical reference хадгална. Энд AI pixel recognition, OCR холболт нэмээгүй; үнэ, материал зэргийг зурагнаас таамаглахгүй. Page постын full_picture metadata-тай яг таарах reference эсвэл хэрэглэгчийн өгсөн product code байвал зөвхөн баталгаатай website result ашиглана. Facebook постын үнэ хариултад орохгүй. Жишиг/demo эсвэл олон кодтой, дүн нь тодорхойгүй эхийг баталгаа гэж үзэхгүй.

Баттай мэдээлэлгүй үед image_handover reply болон Meta Page Inbox pass_thread_control оролдлого хийнэ. Автоматаар нэр/код дахин нэхэж гацахгүй. Meta API шилжүүлэлтийг зөвшөөрөхгүй бол шилжсэн гэж худал хэлэхгүй; Чимгээ 9912 9016 нь шууд холбоо барих суваг хэвээр. Native queue dedup/retry нь photo/question event тус бүрийг нэг удаа дуусгана; зурагтай холбоотой шинэ sender-ийн мэндчилгээг мөн нэгтгэнэ.

Зурагт байсан “Таны онцгой мөч...” урт мэндчилгээ энэ repository-д байхгүй. Page-ийн Instant reply эсвэл өөр responder идэвхтэй байвал манай код түүний мессежийг устгах/унтраахгүй. Meta Business Suite → Inbox → Automations хэсгийн Instant reply, мөн холбоотой өөр автомат responder-ийг Page-ийн эрхтэй орчноос шалгана. Энэ орчинд хэрэглэгчийн Facebook browser authentication нэвтрэлт байхгүй.

Сайтын барааны JSON-LD, JSON state болон өөрийн домэйны JavaScript дахь тогтмол өгөгдлийг ажиллуулахгүйгээр уншиж, код бүрээр тусдаа индекс үүсгэнэ. Тодорхой зарласан public catalogue API-г GET-ээр уншина. `/website-status` дээр `productCount`, `sampleProductCodes` харагдана. MD5 ба MD50 тусдаа; размерын үлдэгдлийг нийт үлдэгдэл гэж тайлбарлахгүй.

Барааны кодын богино хариулт баталгаатай зураг болон шууд холбоостой бол Messenger generic template нэг карт илгээнэ: зураг, мэндчилгээ/код, үнэ/размер, «Барааг үзэх» товч. Нэмэлт давхар текст илгээхгүй. Барааны холбоосыг тухайн сайтын metadata, HTML холбоос, copy-link template эсвэл URL query унших/бичих кодоос гаргана; нүүр хуудас руу орлуулахгүй.

Сайтын шууд барааны URL олдохгүй бол chatbot Worker-ийн `/products/CODE` бодит хуудас руу холбоно. Тэнд chimegee.mn-ээс татсан тухайн кодын зураг, үнэ, размер, тайлбар болон шинэчилсэн огноог харуулна. Чат дахь картын зураг болон товч ижил барааны хуудас нээнэ. Сайтын шууд URL олдвол үндсэн сайтын холбоосыг давуу ашиглана. Үндсэн chimegee.mn сайтын кодыг өөрчлөөгүй.

Захиалгын одоогийн чиглүүлэлт: хэрэглэгчийн чат болон барааны хуудасны захиалгын товч зөвхөн https://chimegee.mn/?view=order руу очно. Хуучин Worker захиалгын холбоосыг хариу илгээхийн өмнө, cached job-д ч солино. Хуучин дотоод бүртгэл/ажилтны хуудас хадгалагдана; хэрэглэгчид тийш чиглүүлэхгүй. Сайтын захиалгын төлөвийг шууд уншдаг гэж амлахгүй.

Page болон Messenger эрхийн шалгалт: ажилтны нэвтрэлтийн cookie-той `GET /api/staff/orders/messenger-check`. Public Page identity/about/phone/location/hours-ыг Graph-аар шалгаж, эзэмшигчийн өгсөн profile ID-тай тулгана. Хувийн чатад зөвхөн conversations/messages endpoint-ийн `fields=id&limit=1` metadata хүсэж эрхийг шалгана. Харилцагчийн нэр, текст, хавсралт авахгүй; conversation/message ID-г хариунд буцаахгүй, хадгалахгүй, нийтэд ашиглах санд оруулахгүй. Endpoint нь staff auth-гүй 401 буцаана.

## Хариулж чадаагүй асуултын жагсаалт

`unanswered.js` нь бот хариулж чадаагүй асуултыг D1-ийн `chatbot-chimgee-questions` сангийн `unanswered` хүснэгтэд хадгална (`QUESTION_LOG` binding). Ижил асуултыг нэг мөрөнд тоолж, утас, имэйл, холбоосыг нууна; илгээгчийн ID хадгалахгүй. Захиалгын явц дахь болон эрүүл мэндийн мессежийг бүртгэхгүй. Дээд тал нь 2000 мөр, сүүлд асууснаас хойш 90 хоног хадгална. Binding байхгүй эсвэл сан саатсан үед хариулт хэвийн ажиллана. Хүснэгтийг `migrations/0001_unanswered.sql` тодорхойлно. Preview нь тусдаа `chatbot-chimgee-questions-preview` сан ашиглана.

```sh
npx wrangler d1 execute chatbot-chimgee-questions --remote --command "SELECT question, reason, count, last_at FROM unanswered WHERE status='open' ORDER BY count DESC LIMIT 100"
```
