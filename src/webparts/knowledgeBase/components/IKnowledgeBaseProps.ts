import type { KbService } from '../services/KbService';

export interface IKnowledgeBaseProps {
  service?: KbService;
  /** Fehler beim Verbinden mit der Bibliothek. */
  initError?: string;
  title: string;
  libraryTitle: string;
  showTree: boolean;
  isDarkTheme: boolean;
  onConfigure: () => void;
}
