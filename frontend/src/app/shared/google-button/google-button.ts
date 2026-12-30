import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { GoogleButtonText, GoogleIdentity } from '../../core/services/google-identity';
import { ThemeService } from '../../core/services/theme';

/** Bouton officiel de Google ; émet le jeton d'identité à vérifier par l'API. */
@Component({
  selector: 'app-google-button',
  templateUrl: './google-button.html',
  styleUrl: './google-button.scss',
})
export class GoogleButton {
  readonly text = input<GoogleButtonText>('continue_with');
  readonly credential = output<string>();
  readonly failed = signal(false);

  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly google = inject(GoogleIdentity);
  private readonly theme = inject(ThemeService);
  private destroyed = false;
  private readonly listener = (credential: string) => this.credential.emit(credential);

  constructor() {
    // Le bouton est redessiné si le thème change.
    afterRenderEffect(() => void this.render(this.text(), this.theme.isDark()));

    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.google.release(this.listener);
    });
  }

  private async render(text: GoogleButtonText, dark: boolean): Promise<void> {
    try {
      await this.google.load();
      if (this.destroyed) return;
      this.google.renderButton(this.container().nativeElement, { text, dark }, this.listener);
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }
}
