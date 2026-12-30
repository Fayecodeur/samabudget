import { DOCUMENT, Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export type GoogleButtonText = 'signin_with' | 'signup_with' | 'continue_with';

/** Partie utilisée de la bibliothèque « Google Identity Services ». */
interface GoogleLibrary {
  initialize(config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
  }): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
}

type GoogleWindow = Window & { google?: { accounts?: { id?: GoogleLibrary } } };

const SCRIPT_URL = 'https://accounts.google.com/gsi/client?hl=fr';

@Injectable({
  providedIn: 'root',
})
export class GoogleIdentity {
  /** Sans identifiant client, aucun élément Google n'est affiché. */
  readonly isConfigured = !!environment.googleClientId;

  private document = inject(DOCUMENT);
  private loading?: Promise<GoogleLibrary>;
  private library?: GoogleLibrary;
  private listener?: (credential: string) => void;

  /** Charge la bibliothèque à la première utilisation ; un échec est réessayable. */
  async load(): Promise<void> {
    this.loading ??= this.loadScript();
    try {
      const library = await this.loading;
      if (this.library) return;
      this.library = library;
      // Une seule fois par page : Google ne retient que le dernier appel.
      library.initialize({
        client_id: environment.googleClientId,
        callback: ({ credential }) => {
          if (credential) this.listener?.(credential);
        },
      });
    } catch (error) {
      this.loading = undefined;
      throw error;
    }
  }

  /** À appeler après `load()`. Le jeton va au dernier bouton affiché. */
  renderButton(
    container: HTMLElement,
    options: { text: GoogleButtonText; dark: boolean },
    listener: (credential: string) => void,
  ): void {
    this.listener = listener;
    container.replaceChildren();
    this.library?.renderButton(container, {
      type: 'standard',
      theme: options.dark ? 'filled_black' : 'outline',
      size: 'large',
      text: options.text,
      locale: 'fr',
      // Largeurs acceptées par Google : 400 px au plus.
      width: Math.min(400, Math.max(200, container.clientWidth)),
    });
  }

  /** Un jeton reçu après la fermeture du bouton est ignoré. */
  release(listener: (credential: string) => void): void {
    if (this.listener === listener) this.listener = undefined;
  }

  private loadScript(): Promise<GoogleLibrary> {
    const find = () => (this.document.defaultView as GoogleWindow | null)?.google?.accounts?.id;

    return new Promise((resolve, reject) => {
      const existing = find();
      if (existing) return resolve(existing);

      const script = this.document.createElement('script');
      const fail = () => {
        script.remove();
        reject(new Error('Bibliothèque Google indisponible'));
      };
      script.src = SCRIPT_URL;
      script.async = true;
      script.onload = () => {
        const library = find();
        if (library) resolve(library);
        else fail();
      };
      script.onerror = fail;
      this.document.head.appendChild(script);
    });
  }
}
