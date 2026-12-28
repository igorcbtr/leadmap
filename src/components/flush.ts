/** Редактор отдаёт окну клиента: сохранить несохранённое. false, если сохранить нельзя. */
export interface Flush {
  flush: () => Promise<boolean>;
}
