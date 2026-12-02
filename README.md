# АБЗ-ВАД — складской учёт асфальтобетонного завода

Мобильное приложение (React Native + Expo) и REST API (Node.js + Express + Prisma + MySQL)
для учёта материалов: заявки, закупка, поступление по накладным, выдача, списание,
перемещения между складами, инвентаризация, отчёты и аудит.

| Папка | Что внутри |
|---|---|
| `abz-vad-mobile/` | Приложение: Expo SDK 58, Expo Router, TanStack Query, Zustand, React Hook Form + Zod |
| `abz-vad-backend/` | Сервер: Express 5, Prisma 7, MySQL 8, JWT, Swagger (`/api/docs`) |

Складские процессы и роли описаны в [`abz-vad-mobile/docs/PROCESSES.md`](abz-vad-mobile/docs/PROCESSES.md).

## Запуск для разработки

Нужны Node.js ≥ 20.19, MySQL Server 8 (порт 3306) и Expo Go на телефоне.

### 1. База данных
Под `root` (например, в MySQL Workbench) создайте базы и пользователя:
```sql
CREATE DATABASE abz_vad CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE abz_vad_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'abz_vad'@'localhost' IDENTIFIED BY 'придумайте_пароль';
GRANT ALL PRIVILEGES ON abz_vad.* TO 'abz_vad'@'localhost';
GRANT ALL PRIVILEGES ON abz_vad_shadow.* TO 'abz_vad'@'localhost';
```
Нет MySQL — можно поднять его в Docker: `cd abz-vad-backend && docker compose up -d` (порт 3307).

### 2. Сервер
```powershell
cd abz-vad-backend
npm install
copy .env.example .env      # укажите пароль БД и JWT_ACCESS_SECRET (≥ 32 случайных символа)
npx prisma migrate deploy
npx prisma db seed          # тестовые склады, товары, заявки и пользователи
npm run dev                 # http://localhost:3000/api/v1, документация — /api/docs
```
Сквозной тест процессов (при запущенном сервере): `node tests/smoke.mjs`.

### 3. Приложение
```powershell
cd abz-vad-mobile
npm install
npx expo start -c
```
Отсканируйте QR-код в Expo Go. Телефон и компьютер — в одной Wi-Fi сети; адрес сервера
приложение определяет само (IP компьютера с Metro, порт 3000).

Тестовые учётные записи (после seed): `admin / Admin12345`, `manager / Manager12345`,
`sklad1`, `sklad2`, `sklad3` / `Sklad12345`.
