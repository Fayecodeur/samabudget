import { TestBed } from '@angular/core/testing';
import { GoogleIdentity } from '../../core/services/google-identity';
import { ThemeService } from '../../core/services/theme';
import { GoogleButton } from './google-button';

describe('GoogleButton', () => {
  const create = async (load: () => Promise<void>) => {
    localStorage.clear();
    const google = { load: vi.fn(load), renderButton: vi.fn(), release: vi.fn() };
    TestBed.configureTestingModule({
      providers: [{ provide: GoogleIdentity, useValue: google }],
    });
    const fixture = TestBed.createComponent(GoogleButton);
    fixture.componentRef.setInput('text', 'signup_with');
    await fixture.whenStable();
    return { google, fixture };
  };

  it('affiche le bouton, émet le jeton et se libère à la fermeture', async () => {
    const { google, fixture } = await create(async () => undefined);
    const [, options, listener] = google.renderButton.mock.calls[0];
    expect(options).toEqual({ text: 'signup_with', dark: false });

    const received: string[] = [];
    fixture.componentInstance.credential.subscribe((value) => received.push(value));
    listener('jeton');
    expect(received).toEqual(['jeton']);

    fixture.destroy();
    expect(google.release).toHaveBeenCalledWith(listener);
  });

  it('se redessine quand le thème change', async () => {
    const { google, fixture } = await create(async () => undefined);
    TestBed.inject(ThemeService).toggleTheme();
    await fixture.whenStable();
    expect(google.renderButton.mock.lastCall?.[1].dark).toBe(true);
    TestBed.inject(ThemeService).toggleTheme();
  });

  it('prévient si Google est injoignable', async () => {
    const { google, fixture } = await create(() => Promise.reject(new Error('bloqué')));
    await fixture.whenStable();
    expect(google.renderButton).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Connexion Google indisponible');
  });
});
