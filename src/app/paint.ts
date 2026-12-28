// Linked in the head of every page of the extension, before its styles' first paint: an extension page may not hold an inline script.
import { lastLook, wear } from '../ui/appearance.ts';

wear(lastLook());
