import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { User } from '../../shared/models/user.model';

@Injectable({
  providedIn: 'root',
})
export class UserService {
  private apiUrl = `${environment.apiUrl}/users`;

  constructor(private http: HttpClient) {}

  getProfile(): Observable<User> {
    return this.http.get<User>(`${this.apiUrl}/profile`);
  }

  /** `token` est renvoyé quand l'e-mail change : l'ancien jeton est révoqué. */
  updateProfile(
    data: Partial<User> & { currentPassword?: string },
  ): Observable<User & { token?: string }> {
    return this.http.put<User & { token?: string }>(`${this.apiUrl}/profile`, data);
  }
  changePassword(
    currentPassword: string,
    newPassword: string,
  ): Observable<{ message: string; token?: string }> {
    return this.http.put<{ message: string; token?: string }>(`${this.apiUrl}/change-password`, {
      currentPassword,
      newPassword,
    });
  }

  linkGoogle(
    credential: string,
    currentPassword: string,
  ): Observable<{ message: string; googleEmail: string }> {
    return this.http.post<{ message: string; googleEmail: string }>(`${this.apiUrl}/google/link`, {
      credential,
      currentPassword,
    });
  }

  /** `token` remplace celui de la session : les autres sont révoquées. */
  unlinkGoogle(currentPassword: string): Observable<{ message: string; token: string }> {
    return this.http.delete<{ message: string; token: string }>(`${this.apiUrl}/google/link`, {
      body: { currentPassword },
    });
  }
}
