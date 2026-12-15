/// CradleOS Casino — Coinflip. Call heads or tails; win pays 1.96x gross
/// (2% house edge). Single-tx settle: randomness consumed once, outcome and
/// payout emitted in the result event for provably-fair audit.
module cradleos_casino::coinflip {
    use sui::random::{Self, Random};
    use sui::coin::{Self, Coin};
    use sui::event;
    use cradleos_casino::house::{Self, House};
    use core::entity::Entity;

    const EBadParams:   u64 = 0;

    /// Gross win multiplier in basis points (10000 = 1x). 19600 = 1.96x → 2% edge.
    const WIN_BPS: u64 = 19600;

    public struct FlipResult has copy, drop {
        player: address,
        wager: u64,
        choice: u8,   // 0 = heads, 1 = tails
        result: u8,
        payout: u64,
    }

    /// Gross payout for a flip. Pure — deterministic unit tests.
    public fun payout_for(amount: u64, choice: u8, result: u8): u64 {
        if (choice == result) {
            (((amount as u128) * (WIN_BPS as u128) / 10000) as u64)
        } else { 0 }
    }

    entry fun play<T>(
        house: &mut House<T>,
        r: &Random,
        character: &Entity,
        wager: Coin<T>,
        choice: u8,
        ctx: &mut TxContext,
    ) {
        house::assert_character(house, character, ctx);
        assert!(choice <= 1, EBadParams);
        let player = tx_context::sender(ctx);
        let max_payout = (((coin::value(&wager) as u128) * (WIN_BPS as u128) / 10000) as u64);
        let amount = house::take_wager_amount_exposure(house, &wager, max_payout, ctx);
        house::deposit_stake(house, coin::into_balance(wager));

        let mut g = random::new_generator(r, ctx);
        let result = random::generate_u8_in_range(&mut g, 0, 1);
        let payout = payout_for(amount, choice, result);
        house::pay_winnings(house, payout, player, ctx);

        event::emit(FlipResult { player, wager: amount, choice, result, payout });
    }

    // ── Tests ────────────────────────────────────────────────────────────────
    #[test_only] use sui::test_scenario;
    #[test_only] use sui::sui::SUI;
    #[test_only] use cradleos_casino::test_fixture;

    #[test]
    fun test_payout_math() {
        assert!(payout_for(100, 0, 0) == 196, 0);
        assert!(payout_for(100, 1, 1) == 196, 1);
        assert!(payout_for(100, 0, 1) == 0, 2);
        assert!(payout_for(1_000_000_000, 1, 1) == 1_960_000_000, 3);
    }

    #[test]
    fun test_play_settles() {
        let admin = @0xAD;
        let player = @0xBE;
        let mut sc = test_scenario::begin(@0x0);
        { random::create_for_testing(test_scenario::ctx(&mut sc)); };
        test_scenario::next_tx(&mut sc, admin);
        {
            let ctx = test_scenario::ctx(&mut sc);
            let seed = coin::mint_for_testing<SUI>(1_000_000, ctx);
            let cap = house::create<SUI>(seed, 10_000, 1, ctx);
            transfer::public_transfer(cap, admin);
        };
        let character = test_fixture::bootstrap_with_character(&mut sc, admin, player);
        test_scenario::next_tx(&mut sc, player);
        {
            let mut house = test_scenario::take_shared<House<SUI>>(&sc);
            let r = test_scenario::take_shared<Random>(&sc);
            let ctx = test_scenario::ctx(&mut sc);
            let bet = coin::mint_for_testing<SUI>(100, ctx);
            play<SUI>(&mut house, &r, &character, bet, 0, ctx);
            assert!(house::bets_settled(&house) == 1, 0);
            test_scenario::return_shared(house);
            test_scenario::return_shared(r);
        };
        test_fixture::destroy_character(&mut sc, admin, character);
        test_scenario::end(sc);
    }

    /// Cycle 8 identity gate: a character owned by someone else cannot be used to bet.
    #[test, expected_failure(abort_code = 7, location = cradleos_casino::house)]
    fun test_other_players_character_rejected() {
        let admin = @0xAD;
        let player = @0xBE;
        let thief = @0xC0FFEE;
        let mut sc = test_scenario::begin(@0x0);
        { random::create_for_testing(test_scenario::ctx(&mut sc)); };
        test_scenario::next_tx(&mut sc, admin);
        {
            let ctx = test_scenario::ctx(&mut sc);
            let seed = coin::mint_for_testing<SUI>(1_000_000, ctx);
            let cap = house::create<SUI>(seed, 10_000, 1, ctx);
            transfer::public_transfer(cap, admin);
        };
        let character = test_fixture::bootstrap_with_character(&mut sc, admin, player);
        test_scenario::next_tx(&mut sc, thief);
        {
            let mut house = test_scenario::take_shared<House<SUI>>(&sc);
            let r = test_scenario::take_shared<Random>(&sc);
            let ctx = test_scenario::ctx(&mut sc);
            let bet = coin::mint_for_testing<SUI>(100, ctx);
            play<SUI>(&mut house, &r, &character, bet, 0, ctx);
            test_scenario::return_shared(house);
            test_scenario::return_shared(r);
        };
        test_fixture::destroy_character(&mut sc, admin, character);
        test_scenario::end(sc);
    }

    /// Cycle 8 identity gate: a world entity with no identity component (an assembly,
    /// for example) is not a character and cannot be used to bet.
    #[test, expected_failure(abort_code = core::entity::EComponentMissing)]
    fun test_entity_without_identity_rejected() {
        let admin = @0xAD;
        let player = @0xBE;
        let mut sc = test_scenario::begin(@0x0);
        { random::create_for_testing(test_scenario::ctx(&mut sc)); };
        test_scenario::next_tx(&mut sc, admin);
        {
            let ctx = test_scenario::ctx(&mut sc);
            let seed = coin::mint_for_testing<SUI>(1_000_000, ctx);
            let cap = house::create<SUI>(seed, 10_000, 1, ctx);
            transfer::public_transfer(cap, admin);
        };
        test_fixture::bootstrap_world(&mut sc, admin);
        let bare = test_fixture::mint_bare_entity(&mut sc, admin, 1);
        test_scenario::next_tx(&mut sc, player);
        {
            let mut house = test_scenario::take_shared<House<SUI>>(&sc);
            let r = test_scenario::take_shared<Random>(&sc);
            let ctx = test_scenario::ctx(&mut sc);
            let bet = coin::mint_for_testing<SUI>(100, ctx);
            play<SUI>(&mut house, &r, &bare, bet, 0, ctx);
            test_scenario::return_shared(house);
            test_scenario::return_shared(r);
        };
        test_fixture::destroy_bare_entity(&mut sc, admin, bare);
        test_scenario::end(sc);
    }
}
