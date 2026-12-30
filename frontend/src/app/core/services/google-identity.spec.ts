import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { GoogleIdentity } from './google-identity';

type Callback = (response: { credential?: string }) => void;

describe('GoogleIdentity', () => {
  let service: GoogleIdentity;
  let library: { initialize: ReturnType<typeof vi.fn>; renderButton: ReturnType<typeof vi.fn> };
  const page = window as unknown as { google?: unknown };
  const scripts = () => document.querySelectorAll<HTMLScriptElement>('script[src*="gsi/client"]');
  const receive = (credential?: string) =>
    (library.initialize.mock.calls[0][0].callback as Callback)({ credential });

  beforeEach(() => {
    library = { initialize: vi.fn(), renderButton: vi.fn() };
    page.google = { accounts: { id: library } };
    service = TestBed.inject(GoogleIdentity);
  });

  afterEach(() => {
    delete page.google;
    scripts().forEach((script) => script.remove());
  });

  it('initialise Google une seule fois avec l’identifiant public', async () => {
    await Promise.all([service.load(), service.load()]);
    await service.load();
    expect(library.initialize).toHaveBeenCalledTimes(1);
    expect(library.initialize.mock.calls[0][0].client_id).toBe(environment.googleClientId);
  });

  it('transmet le jeton au dernier bouton affiché, puis plus rien après sa fermeture', async () => {
    await service.load();
    const first = vi.fn();
    const second = vi.fn();
    const options = { text: 'signin_with', dark: false } as const;
    service.renderButton(document.createElement('div'), options, first);
    service.renderButton(document.createElement('div'), options, second);

    service.release(first);
    receive('jeton');
    receive(undefined);
    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls).toEqual([['jeton']]);

    service.release(second);
    receive('trop-tard');
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('peut réessayer après un échec de chargement', async () => {
    delete page.google;
    const failure = service.load();
    expect(scripts().length).toBe(1);
    expect(scripts()[0].src).toBe('https://accounts.google.com/gsi/client?hl=fr');
    scripts()[0].dispatchEvent(new Event('error'));
    await expect(failure).rejects.toThrow('Bibliothèque Google indisponible');
    expect(scripts().length).toBe(0);

    const retry = service.load();
    page.google = { accounts: { id: library } };
    scripts()[0].dispatchEvent(new Event('load'));
    await retry;
    expect(library.initialize).toHaveBeenCalledTimes(1);
  });
});
