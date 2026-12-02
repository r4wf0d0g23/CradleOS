import { Transaction } from '@mysten/sui/transactions';
import { isValidTransactionDigest, normalizeSuiAddress } from '@mysten/sui/utils';
import { assertCycleCompatible } from './transactionCompatibility';

export function reviewedTransaction(input: Transaction | Uint8Array | string, address: string) {
  const tx = Transaction.from(input);
  const sender = tx.getData().sender;
  if (sender && normalizeSuiAddress(sender) !== normalizeSuiAddress(address)) throw Error('Transaction sender differs from connected wallet.');
  tx.setSender(address);
  assertCycleCompatible(tx);
  return tx;
}
export function confirmedDigest(result: unknown): string {
  const r = result as { $kind?: string; Transaction?: { digest?: string; status?: { success?: boolean } }; FailedTransaction?: unknown } | null;
  if (r?.$kind === 'FailedTransaction') throw Error('Transaction failed.');
  if (r?.$kind !== 'Transaction' || r.Transaction?.status?.success !== true ||
    !r.Transaction.digest || !isValidTransactionDigest(r.Transaction.digest)) throw Error('Transaction outcome unverified. Check activity before retrying.');
  return r.Transaction.digest;
}

export async function prepareReviewedTransaction(input: Transaction, address: string, options: Parameters<Transaction['build']>[0]) {
  const tx = reviewedTransaction(input, address);
  const bytes = await tx.build(options);
  const transaction = reviewedTransaction(bytes, address);
  const digest = await transaction.getDigest();
  return { transaction, bytes, digest };
}
export function confirmReviewedResult(result: unknown, reviewed: {bytes: Uint8Array; digest: string}) {
  const digest = confirmedDigest(result);
  const returned = (result as {Transaction?:{bcs?:Uint8Array}}).Transaction?.bcs;
  if (digest !== reviewed.digest || !returned || returned.length !== reviewed.bytes.length || returned.some((b,i)=>b!==reviewed.bytes[i])) throw Error('Executed transaction differs from review. Check wallet activity before retrying.');
  return digest;
}
