'use client';

import { create } from 'zustand';
import type { ReportTarget } from '@/lib/reports';

/** What the report dialog is open for, if anything. */
export const useReportDialog = create<{ target: ReportTarget | null }>(() => ({ target: null }));
export const openReport = (target: ReportTarget) => useReportDialog.setState({ target });
export const closeReport = () => useReportDialog.setState({ target: null });
