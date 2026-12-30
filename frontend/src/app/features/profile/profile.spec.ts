import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { environment } from '../../../environments/environment';
import { GoogleIdentity } from '../../core/services/google-identity';
import { NotificationService } from '../../core/services/notification';
import { GoogleButton } from '../../shared/google-button/google-button';
import { User } from '../../shared/models/user.model';
import { Profile } from './profile';

describe('Profile : compte Google', () => {
  const api = `${environment.apiUrl}/users`;
  const notification = { success: vi.fn(), error: vi.fn() };

  const create = async (account: Partial<User>) => {
    localStorage.setItem('auth_token', 'ancien');
    notification.success.mockReset();
    notification.error.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NotificationService, useValue: notification },
        {
          provide: GoogleIdentity,
          useValue: {
            isConfigured: true,
            load: async () => undefined,
            renderButton: vi.fn(),
            release: vi.fn(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Profile);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne(`${api}/profile`)
      .flush({ _id: '1', name: 'Awa', email: 'awa@test.io', ...account });
    await fixture.whenStable();

    const page = fixture.nativeElement as HTMLElement;
    return {
      http,
      page,
      section: () => page.querySelector<HTMLElement>('.google-section'),
      action: () => page.querySelector<HTMLButtonElement>('.google-action'),
      toggle: async () => {
        page.querySelector<HTMLButtonElement>('.google-action')!.click();
        await fixture.whenStable();
      },
      googleButton: () => fixture.debugElement.query(By.directive(GoogleButton)),
      typePassword: async (value: string) => {
        const input = page.querySelector<HTMLInputElement>('.google-section input')!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        await fixture.whenStable();
      },
      stable: () => fixture.whenStable(),
    };
  };

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    localStorage.clear();
  });

  it('associe Google après saisie du mot de passe', async () => {
    const view = await create({ hasPassword: true, googleLinked: false });
    expect(view.action()?.textContent).toContain('Associer');
    expect(view.section()?.textContent).not.toContain('Connecté');
    expect(view.section()?.querySelector('input')).toBeNull();
    await view.toggle();
    expect(view.googleButton()).toBeNull();
    await view.typePassword('motdepasse1');
    view.googleButton().componentInstance.credential.emit('jeton-google');

    const request = view.http.expectOne(`${api}/google/link`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      credential: 'jeton-google',
      currentPassword: 'motdepasse1',
    });
    request.flush({ message: 'Associé', googleEmail: 'autre@gmail.test' });
    await view.stable();

    expect(view.section()?.textContent).toContain('autre@gmail.test');
    expect(view.section()?.textContent).toContain('Connecté');
    expect(view.section()?.querySelector('input')).toBeNull();
    expect(notification.success).toHaveBeenCalledWith('Associé');
  });

  it('garde l’état affiché si l’association est refusée', async () => {
    const view = await create({ hasPassword: true, googleLinked: false });
    await view.toggle();
    await view.typePassword('faux-mdp');
    view.googleButton().componentInstance.credential.emit('jeton-google');
    view.http
      .expectOne(`${api}/google/link`)
      .flush({ message: 'Refusé' }, { status: 400, statusText: 'Bad Request' });
    await view.stable();
    expect(notification.error).toHaveBeenCalledWith('Refusé');
    expect(view.googleButton()).not.toBeNull();
    expect(localStorage.getItem('auth_token')).toBe('ancien');
  });

  it('dissocie Google avec le mot de passe et remplace le jeton de session', async () => {
    const view = await create({
      hasPassword: true,
      googleLinked: true,
      googleEmail: 'autre@gmail.test',
    });
    expect(view.action()?.textContent).toContain('Dissocier');
    expect(view.section()?.querySelector('input')).toBeNull();
    await view.toggle();
    const submit = () => view.section()!.querySelector<HTMLButtonElement>('button[type=submit]')!;
    submit().click();
    view.http.expectNone(`${api}/google/link`);

    await view.typePassword('motdepasse1');
    submit().click();
    const request = view.http.expectOne(`${api}/google/link`);
    expect(request.request.method).toBe('DELETE');
    expect(request.request.body).toEqual({ currentPassword: 'motdepasse1' });
    request.flush({ message: 'Dissocié', token: 'nouveau' });
    await view.stable();

    expect(localStorage.getItem('auth_token')).toBe('nouveau');
    expect(view.section()?.textContent).not.toContain('autre@gmail.test');
  });

  it('« Annuler » referme le formulaire et oublie le mot de passe saisi', async () => {
    const view = await create({ hasPassword: true, googleLinked: true, googleEmail: 'a@b.test' });
    await view.toggle();
    await view.typePassword('motdepasse1');
    expect(view.action()?.textContent).toContain('Annuler');
    await view.toggle();
    expect(view.section()?.querySelector('input')).toBeNull();
    await view.toggle();
    expect(view.section()?.querySelector('input')?.value).toBe('');
  });

  it('compte Google seul : ni dissociation, ni mot de passe, ni changement d’email', async () => {
    const view = await create({
      hasPassword: false,
      googleLinked: true,
      googleEmail: 'awa@test.io',
    });
    expect(view.section()?.textContent).toContain('awa@test.io');
    expect(view.section()?.textContent).toContain('Connecté');
    expect(view.section()?.querySelector('button')).toBeNull();
    expect(view.page.querySelector('.profile-container')?.classList).toContain('google-only');
    expect(view.page.textContent).not.toContain('Modifier le mot de passe');
    expect(view.page.querySelector<HTMLInputElement>('input[type=email]')?.readOnly).toBe(true);
  });

  it('avec une API antérieure, affiche le profil classique sans Google', async () => {
    const view = await create({});
    expect(view.section()).toBeNull();
    expect(view.page.textContent).toContain('Modifier le mot de passe');
    expect(view.page.querySelector<HTMLInputElement>('input[type=email]')?.readOnly).toBe(false);
  });
});
