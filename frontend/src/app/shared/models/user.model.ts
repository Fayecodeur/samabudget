export interface User {
  _id: string;
  name: string;
  email: string;
  /** Renvoyés par le profil uniquement. */
  hasPassword?: boolean;
  googleLinked?: boolean;
  googleEmail?: string;
}
