import { assertCycleCompatible } from './transactionCompatibility';
import { CurrentAccountSigner as WalletSigner } from '@mysten/dapp-kit-core';
import { Transaction } from '@mysten/sui/transactions';
import { toBase64, fromBase64 } from '@mysten/sui/utils';
import { reviewedTransaction, confirmedDigest } from './transactionOutcome';

/** Pin the account/network and submit only the normalized, validated transaction. */
export class CurrentAccountSigner extends WalletSigner {
  private readonly kit: ConstructorParameters<typeof WalletSigner>[0];
  constructor(kit: ConstructorParameters<typeof WalletSigner>[0]) { super(kit); this.kit = kit; }
  private context() {
    const { account } = this.kit.stores.$connection.get();
    if (!account || this.kit.stores.$currentNetwork.get() !== 'testnet') throw Error('Connect your Sui testnet wallet.');
    return account;
  }
  override async signTransaction(bytes: Uint8Array) {
    bytes = bytes.slice();
    assertCycleCompatible(bytes);
    const account = this.context();
    reviewedTransaction(bytes, account.address);
    const signed = await this.kit.signTransaction({ transaction: toBase64(bytes), account, network: this.kit.stores.$currentNetwork.get() });
    const returned = fromBase64(signed.bytes);
    if (returned.length !== bytes.length || returned.some((b, i) => b !== bytes[i])) throw Error('Signed transaction differs from reviewed transaction.');
    if (this.context().address !== account.address) throw Error('Wallet changed after signing.');
    return signed;
  }
  override async signAndExecuteTransaction(input: Parameters<WalletSigner['signAndExecuteTransaction']>[0]) {
    assertCycleCompatible(input.transaction);
    const account = this.context();
    const transaction = reviewedTransaction(input.transaction, account.address);
    const bytes = await transaction.build({ client: this.kit.stores.$currentClient.get() });
    const frozen = reviewedTransaction(bytes, account.address);
    if (this.context() !== account) throw Error('Wallet changed. Review again.');
    const expectedDigest = await frozen.getDigest();
    if (this.context() !== account) throw Error('Wallet changed. Review again.');
    const result = await this.kit.signAndExecuteTransaction({ transaction: Transaction.from(bytes), account, network: this.kit.stores.$currentNetwork.get() });
    const digest = confirmedDigest(result);
    const returned = result.$kind === 'Transaction' ? result.Transaction.bcs : null;
    if (digest !== expectedDigest || !returned || returned.length !== bytes.length || returned.some((b, i) => b !== bytes[i])) throw Error('Executed transaction differs from review. Check wallet activity before retrying.');
    if (this.context() !== account) throw Error('Wallet changed after submission. Check original wallet activity.');
    return result;
  }
}
