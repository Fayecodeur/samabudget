import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNativeDateAdapter } from '@angular/material/core';
import { TransactionForm } from './transaction-form';

describe('TransactionForm', () => {
  it('ouvre une transaction dont la catégorie a été supprimée', () => {
    TestBed.configureTestingModule({
      providers: [
        provideNativeDateAdapter(),
        { provide: MatDialogRef, useValue: {} },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            categories: [],
            transaction: {
              _id: '1',
              type: 'depense',
              amount: 10,
              description: 'Test',
              category: null,
              date: '2026-03-01',
            },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(TransactionForm);
    fixture.detectChanges();

    const form = fixture.componentInstance.form;
    expect(form.value.category).toBe('');
    expect(form.value.description).toBe('Test');
    expect(form.invalid).toBe(true);
  });
});
