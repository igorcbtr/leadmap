'use client';

import { useSyncExternalStore } from 'react';

const never = () => () => {};

/**
 * false в разметке с сервера и до загрузки кода страницы. Пока так, кнопка отправки формы выключена:
 * иначе браузер отправляет форму сам, и пароль оказывается в адресе. Выключенная кнопка отправки
 * блокирует и Enter; method="post" на случай, если форма всё же уйдёт.
 */
export const useReady = () => useSyncExternalStore(never, () => true, () => false);
