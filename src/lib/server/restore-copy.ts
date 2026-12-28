// Где лежит копия прежнего состояния, сделанная перед восстановлением.
import path from 'node:path';
import { config } from '../config.ts';

export const restoreCopy = () => path.join(config().dataDir, 'before-restore.json');
