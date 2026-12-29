import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData } from 'chart.js';
import { DashboardService, DashboardStats } from '../../core/services/dashboard';
import { LoadingSpinner } from '../../shared/loading-spinner/loading-spinner';
import { MatIcon } from '@angular/material/icon';
import { EmptyState } from '../../shared/empty-state/empty-state';
@Component({
  selector: 'app-dashboard',
  imports: [
    CommonModule,
    MatCardModule,
    MatButtonModule,
    BaseChartDirective,
    LoadingSpinner,
    MatIcon,
    EmptyState,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard implements OnInit {
  stats = signal<DashboardStats | null>(null);
  loadFailed = signal(false);
  getChangeDirection(percent: number | null): 'up' | 'down' | 'neutral' {
    if (percent === null || percent === 0) return 'neutral';
    return percent > 0 ? 'up' : 'down';
  }
  getTransactionsSubtext(diff: number, current: number): string {
    if (current === 0 && diff === 0) return "Aucune transaction pour l'instant";
    if (diff === 0) return 'Autant que le mois dernier';
    if (diff > 0) return `${diff} de plus que le mois dernier`;
    return `${Math.abs(diff)} de moins que le mois dernier`;
  }
  pieChartData: ChartData<'pie'> = {
    labels: [],
    datasets: [
      {
        data: [],
      },
    ],
  };

  pieChartOptions: ChartConfiguration<'pie'>['options'] = {
    responsive: true,

    maintainAspectRatio: false,

    plugins: {
      legend: {
        position: 'bottom',

        labels: {
          padding: 18,

          font: {
            family: 'Inter',

            size: 13,

            weight: 'normal',
          },
        },
      },

      tooltip: {
        callbacks: {
          label: (context) => {
            const value = context.raw as number;

            return `${value.toLocaleString('fr-FR')} FCFA`;
          },
        },
      },
    },
  };

  lineChartData: ChartData<'line'> = {
    labels: [],

    datasets: [],
  };

  lineChartOptions: ChartConfiguration<'line'>['options'] = {
    responsive: true,

    maintainAspectRatio: false,

    interaction: {
      mode: 'index',

      intersect: false,
    },

    plugins: {
      legend: {
        position: 'top',

        labels: {
          padding: 20,

          font: {
            family: 'Inter',

            size: 13,

            weight: 'normal',
          },
        },
      },

      tooltip: {
        callbacks: {
          label: (context) => {
            const value = context.raw as number;

            return `${context.dataset.label}: ${value.toLocaleString('fr-FR')} FCFA`;
          },
        },
      },
    },

    scales: {
      x: {
        ticks: {
          font: {
            family: 'Inter',
            size: 11,
          },
          autoSkip: true,
          maxRotation: 0,
        },
      },

      y: {
        ticks: {
          font: {
            family: 'Inter',
            size: 11,
          },
          maxTicksLimit: 5,
          callback: (value) => {
            const num = Number(value);
            if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
            if (num >= 1000) return `${(num / 1000).toFixed(0)}k`;
            return num.toString();
          },
        },
      },
    },
  };

  constructor(private dashboardService: DashboardService) {}

  ngOnInit(): void {
    this.loadStats();
  }

  loadStats(): void {
    this.loadFailed.set(false);
    this.dashboardService.getStats().subscribe({
      next: (data) => {
        this.stats.set(data);

        this.buildPieChart(data);

        this.buildLineChart(data);
      },
      error: () => this.loadFailed.set(true),
    });
  }

  private readonly chartPalette = [
    '#f97316', // orange (primaire)
    '#2563eb', // bleu
    '#16a34a', // vert
    '#dc2626', // rouge
    '#9333ea', // violet
    '#0891b2', // cyan
    '#ca8a04', // jaune foncé
    '#db2777', // rose
    '#4b5563', // gris ardoise
    '#059669', // émeraude
    '#7c3aed', // indigo
    '#ea580c', // orange foncé
  ];

  private buildPieChart(data: DashboardStats): void {
    const labels = Object.keys(data.depensesByCategory);
    const values = Object.values(data.depensesByCategory);

    this.pieChartData = {
      labels,
      datasets: [
        {
          data: values,
          backgroundColor: labels.map((_, i) => this.chartPalette[i % this.chartPalette.length]),
        },
      ],
    };
  }

  private buildLineChart(data: DashboardStats): void {
    this.lineChartData = {
      labels: data.monthlyEvolution.map((m) => {
        const [year, month] = m.month.split('-');

        return new Date(Number(year), Number(month) - 1).toLocaleDateString('fr-FR', {
          month: 'short',
        });
      }),

      datasets: [
        {
          label: 'Revenus',

          data: data.monthlyEvolution.map((m) => m.revenus),

          borderColor: '#16a34a',

          backgroundColor: 'rgba(22,163,74,0.15)',

          tension: 0.4,

          fill: true,

          pointRadius: 4,
        },

        {
          label: 'Dépenses',

          data: data.monthlyEvolution.map((m) => m.depenses),

          borderColor: '#dc2626',

          backgroundColor: 'rgba(220,38,38,0.15)',

          tension: 0.4,

          fill: true,

          pointRadius: 4,
        },
      ],
    };
  }
}
