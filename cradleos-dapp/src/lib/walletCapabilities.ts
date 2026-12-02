import { getWalletFeature } from '@wallet-standard/ui';
import { Assemblies, SponsoredTransactionActions, type SendSponsoredTransactionFn } from '@evefrontier/dapp-kit';
import { useMutation } from '@tanstack/react-query';
import { isValidTransactionDigest } from '@mysten/sui/utils';
import { useDAppKit } from '@mysten/dapp-kit-react';
import { SERVER_ENV } from '../constants';

export function vaultCapabilities(features: Record<string, unknown>) {
  const sponsored = features['evefrontier:sponsoredTransaction'] as { version?: string; signSponsoredTransaction?: unknown } | undefined;
  const build = features['evefrontier:vaultVersion'] as { vaultVersion?: string; commit?: string; platform?: string } | undefined;
  const version = sponsored?.version;
  const buildVersion = build?.vaultVersion ?? null;
  const parts = buildVersion?.match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/);
  const entityBuild = !!parts && (Number(parts[1]) > 0 || Number(parts[2]) >= 1);
  const callable = typeof sponsored?.signSponsoredTransaction === 'function';
  return { buildVersion, commit: build?.commit ?? null, platform: build?.platform ?? null,
    protocol: !callable ? 'unsupported' : version === '1.0.1' || entityBuild ? 'entity'
      : version === '1.0.0' && (!buildVersion || !!parts) ? 'assembly' : 'unknown' } as const;
}
export function assertAssemblySponsorship(features: Record<string, unknown>, network: string, tenant: string) {
  if (network !== 'testnet' || tenant !== 'stillness') throw Error('Unsupported network or tenant.');
  const capabilities = vaultCapabilities(features);
  if (capabilities.protocol !== 'assembly') throw Error('Sponsored action unavailable for this wallet version.');
}
/** No automatic paid-gas retry after rejection, timeout or uncertain submission. */
export function useCompatibleSponsoredTransaction() {
  const kit = useDAppKit();
  return useMutation({
    retry: false,
    mutationFn: async (input: Parameters<SendSponsoredTransactionFn>[0]) => {
      const { wallet, account } = kit.stores.$connection.get();
      if (!wallet || !account) throw Error('Connect EVE Vault.');
      const features: Record<string, unknown> = {};
      for (const name of ['evefrontier:sponsoredTransaction', 'evefrontier:vaultVersion'] as const) {
        if (wallet.features.includes(name)) features[name] = getWalletFeature(wallet, name);
      }
      assertAssemblySponsorship(features, kit.stores.$currentNetwork.get(), input.tenant ?? SERVER_ENV);
      if (input.account && input.account !== account.address) throw Error('Wallet changed. Review again.');
      if (![SponsoredTransactionActions.LINK_SMART_GATE, SponsoredTransactionActions.UNLINK_SMART_GATE].includes(input.txAction) || input.assembly.type !== Assemblies.SmartGate) throw Error('Unsupported sponsored action.');
      const item = input.assembly.item_id;
      if (typeof item !== 'number' || !Number.isSafeInteger(item) || item <= 0) throw Error('Gate identity unavailable.');
      const feature = features['evefrontier:sponsoredTransaction'] as { signSponsoredTransaction: (payload: unknown) => Promise<{digest: string}> };
      // Exact selected wallet feature, one invocation, no name/version registry lookup or retries.
      const result = await feature.signSponsoredTransaction({ txAction: input.txAction, assembly: item, assemblyType: 'gates', tenant: SERVER_ENV });
      if (!result.digest || !isValidTransactionDigest(result.digest)) throw Error('Outcome unverified. Check wallet activity before retrying.');
      if (kit.stores.$connection.get().account !== account || kit.stores.$connection.get().wallet !== wallet || kit.stores.$currentNetwork.get() !== 'testnet') throw Error('Wallet changed after submission. Check original wallet activity.');
      return result;
    },
  });
}
