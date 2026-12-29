import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';
import { Dashboard } from './dashboard';
import { DashboardService } from '../../core/services/dashboard';

describe('Dashboard', () => {
  it('affiche une erreur et permet de réessayer', async () => {
    let calls = 0;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: DashboardService,
          useValue: {
            getStats: () => {
              calls++;
              return throwError(() => new Error('hors service'));
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Dashboard);
    fixture.detectChanges();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Chargement impossible');
    element.querySelector('button')!.click();
    expect(calls).toBe(2);
  });
});
