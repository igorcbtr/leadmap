// Забыт пароль: остановите приложение и выполните `npm run reset-password`.
// Если запускаете приложение не на порту 3000, укажите его в LEADMAP_PORT.
import { config } from '../src/lib/config.ts';
import { resetPassword } from '../src/lib/db/reset-password.ts';

const { dataDir } = config();
const result = await resetPassword(dataDir, Number(process.env.LEADMAP_PORT) || 3000);

if (result.ok) {
  console.log(`Пароль сброшен. Клиентов в базе: ${result.clients}.`);
  console.log(`Копия базы до сброса: ${result.copy}`);
  console.log('Запустите приложение (npm start) и придумайте новый пароль.');
} else {
  console.error(
    result.reason === 'running'
      ? 'Приложение запущено. Остановите его (Ctrl+C в окне, где выполнен npm start) и повторите. Ничего не изменено.'
      : `Базы нет в папке ${dataDir}: сбрасывать нечего. Ничего не создано.`,
  );
  process.exitCode = 1;
}
