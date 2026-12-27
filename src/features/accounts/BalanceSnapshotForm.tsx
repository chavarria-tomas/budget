import { useState, type FormEvent } from 'react';
import { db } from '../../core/db';
import { todayISO } from '../../core/period';
import { recordBalanceSnapshot } from './api';

interface BalanceSnapshotFormProps {
  accountId: string;
  onDone: () => void;
}

export default function BalanceSnapshotForm({ accountId, onDone }: BalanceSnapshotFormProps) {
  const [date, setDate] = useState(todayISO());
  const [balance, setBalance] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const balanceUsd = Number(balance);
    if (!Number.isFinite(balanceUsd)) return;
    await recordBalanceSnapshot(db, { accountId, date, balanceUsd });
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="balance-snapshot-form">
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      <input
        type="number"
        step="0.01"
        placeholder="Current balance (USD)"
        value={balance}
        onChange={(e) => setBalance(e.target.value)}
        required
      />
      <button type="submit">Record</button>
    </form>
  );
}
