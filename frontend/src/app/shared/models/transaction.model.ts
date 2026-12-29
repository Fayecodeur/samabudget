import { CategoryType, Category } from './category.model';

export interface Transaction {
  _id: string;
  type: CategoryType;
  amount: number;
  description: string;
  /** null lorsque la catégorie a été supprimée. */
  category: Category | string | null;
  date: string;
}

export interface TransactionListResponse {
  transactions: Transaction[];
  total: number;
  page: number;
  totalPages: number;
}
