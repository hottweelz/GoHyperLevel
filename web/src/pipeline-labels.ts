import { getLocale } from './i18n';

const DEFAULT_STAGES = ['Neuer Lead', 'Kontaktiert', 'Termin gebucht', 'Angebot', 'Gewonnen'];
const ENGLISH_STAGES = ['New lead', 'Contacted', 'Appointment booked', 'Quote', 'Won'];

/** Translate only the complete built-in pipeline, on a copy used for display. */
export function displayPipeline<T extends { name: string; stages: { name: string }[] }>(pipeline: T): T {
  if (getLocale() !== 'en' || pipeline.name !== 'Vertrieb' || pipeline.stages.length !== DEFAULT_STAGES.length ||
      !pipeline.stages.every((stage, i) => stage.name === DEFAULT_STAGES[i])) return pipeline;
  return { ...pipeline, name: 'Sales', stages: pipeline.stages.map((stage, i) => ({ ...stage, name: ENGLISH_STAGES[i] })) };
}
