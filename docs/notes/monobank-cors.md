# Monobank из браузера (R-01) · 27.11.2026

Вывод: **посредник (Cloudflare Worker) не нужен** — приложение ходит в api.monobank.ua напрямую.

Что проверено (запросы с заголовком `Origin: https://leifhild.github.io`, без настоящего токена):

| Запрос | Ответ | CORS |
|---|---|---|
| `OPTIONS /personal/client-info` (заголовок `X-Token`) | 200 | `Allow-Origin: *`, `Allow-Headers: x-token`, `Allow-Methods: GET,POST` |
| `GET /personal/client-info`, неверный токен | 403 `Unknown 'X-Token'` | `Allow-Origin: *` |
| `GET /personal/statement/0/…`, неверный токен | 403 | `Allow-Origin: *` |
| `GET /bank/currency` | 200 | `Allow-Origin: *` |
| `GET /personal/client-info` без токена | 400 | **нет** заголовка — неважно, приложение всегда шлёт токен |

Не проверено:
- ответ с настоящим токеном — проверим в R-06 на iPhone;
- ответ 429 «слишком часто» — не дёргал API ради этого. Если у 429 нет CORS-заголовка, браузер увидит просто «сетевую ошибку»:
  в R-07 любую сетевую ошибку сразу после прошлого запроса показываем как «Слишком часто, попробуйте через минуту».
