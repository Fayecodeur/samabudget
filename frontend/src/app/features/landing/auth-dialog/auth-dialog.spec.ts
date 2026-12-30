import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { GoogleIdentity } from '../../../core/services/google-identity';
import { GoogleButton } from '../../../shared/google-button/google-button';
import { AuthDialog } from './auth-dialog';

describe('AuthDialog', () => {
  const url = `${environment.apiUrl}/auth/google`;
  const close = vi.fn();
  const navigate = vi.fn();

  const create = async (mode: 'login' | 'register', isConfigured = true) => {
    localStorage.clear();
    close.mockReset();
    navigate.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: { mode } },
        { provide: MatDialogRef, useValue: { close } },
        { provide: Router, useValue: { navigate } },
        {
          provide: GoogleIdentity,
          useValue: {
            isConfigured,
            load: async () => undefined,
            renderButton: vi.fn(),
            release: vi.fn(),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AuthDialog);
    await fixture.whenStable();
    const button = () => fixture.debugElement.query(By.directive(GoogleButton));
    return { fixture, button, http: TestBed.inject(HttpTestingController) };
  };

  afterEach(() => localStorage.clear());

  it('propose Google à la connexion et à l’inscription, pas pour le mot de passe oublié', async () => {
    const { fixture, button } = await create('login');
    expect(button().componentInstance.text()).toBe('signin_with');
    fixture.componentInstance.switchMode('register');
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    expect(button().componentInstance.text()).toBe('signup_with');
    fixture.componentInstance.switchMode('forgot');
    fixture.changeDetectorRef.markForCheck();
    await fixture.whenStable();
    expect(button()).toBeNull();
  });

  it('masque Google sans identifiant client et garde le formulaire classique', async () => {
    const { fixture, button } = await create('login', false);
    expect(button()).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('input').length).toBe(2);
  });

  it('ouvre la session avec le jeton de l’API, sans double envoi', async () => {
    const { button, http } = await create('login');
    button().componentInstance.credential.emit('jeton-google');
    button().componentInstance.credential.emit('jeton-google');
    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ credential: 'jeton-google' });
    request.flush({ message: 'ok', token: 'jwt', user: { name: 'Awa', email: 'a@test.io' } });

    expect(localStorage.getItem('auth_token')).toBe('jwt');
    expect(close).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/app/dashboard']);
  });

  it('affiche le refus de l’API sans ouvrir de session', async () => {
    const { fixture, button, http } = await create('register');
    button().componentInstance.credential.emit('jeton-google');
    http
      .expectOne(url)
      .flush({ message: 'Adresse déjà utilisée' }, { status: 409, statusText: 'Conflict' });
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.error-message').textContent).toContain(
      'Adresse déjà utilisée',
    );
    expect(localStorage.getItem('auth_token')).toBeNull();
    expect(close).not.toHaveBeenCalled();
    expect(fixture.componentInstance.isSubmitting()).toBe(false);
  });

  it('conserve la connexion classique', async () => {
    const { fixture, http } = await create('login');
    fixture.componentInstance.loginForm.setValue({ email: 'a@test.io', password: 'motdepasse1' });
    fixture.nativeElement.querySelector('button[type=submit]').click();
    const request = http.expectOne(`${environment.apiUrl}/auth/login`);
    expect(request.request.body).toEqual({ email: 'a@test.io', password: 'motdepasse1' });
    request.flush({ message: 'ok', token: 'jwt', user: { name: 'A', email: 'a@test.io' } });
    expect(localStorage.getItem('auth_token')).toBe('jwt');
  });
});
