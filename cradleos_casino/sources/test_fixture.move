/// CradleOS Casino — shared TEST-ONLY fixture helpers (Cycle 8 world)
///
/// Every wager entry point takes the player's character, a world `Entity` that
/// carries the `character::identity` component, and calls
/// `house::assert_character`, which requires `identity::owner(entity) == sender`.
/// A unit test therefore needs a real character entity owned by the test player.
///
/// Creating one mirrors the world's own character flow: `entity::new` and
/// `identity::install` each return a request that only the world admin can
/// complete. That is also why a player cannot forge a character on chain.
///
/// `#[test_only]`: compiled only under `sui move test`, never published.
#[test_only]
module cradleos_casino::test_fixture;

use character::identity;
use core::admin_service::{Self, AdminACL};
use core::entity::{Self, Entity};
use core::object_registry::{Self, ObjectRegistry};
use sui::test_scenario::{Self, Scenario};

/// Tenant string used for all test characters.
const TEST_TENANT: vector<u8> = b"test";

/// Default tribe id for test characters.
const TEST_TRIBE_ID: u32 = 1;

/// Stand up the world-side registry and admin list. Call ONCE per scenario, in a
/// tx sent by `admin`, AFTER the House is created.
public fun bootstrap_world(sc: &mut Scenario, admin: address) {
    test_scenario::next_tx(sc, admin);
    {
        let ctx = test_scenario::ctx(sc);
        object_registry::init_for_testing(ctx);
        admin_service::init_for_testing(ctx);
    };
    test_scenario::next_tx(sc, admin);
}

/// Create a character entity owned by `player`. `game_id` must be unique within a
/// scenario. MUST be called after `bootstrap_world`; runs in a tx sent by `admin`.
/// Callers then `test_scenario::next_tx(sc, player)` before invoking `play`.
public fun mint_character(
    sc: &mut Scenario,
    admin: address,
    player: address,
    game_id: u32,
): Entity {
    test_scenario::next_tx(sc, admin);
    let mut registry = test_scenario::take_shared<ObjectRegistry>(sc);
    let acl = test_scenario::take_shared<AdminACL>(sc);
    let (mut character, mut req) = entity::new(&mut registry, (game_id as u64), TEST_TENANT.to_string());
    admin_service::verify_admin(&mut req, &acl, test_scenario::ctx(sc));
    character.complete_request(req);
    let mut req = identity::install(&mut character, TEST_TRIBE_ID, player, test_scenario::ctx(sc));
    admin_service::verify_admin(&mut req, &acl, test_scenario::ctx(sc));
    character.complete_request(req);
    test_scenario::return_shared(registry);
    test_scenario::return_shared(acl);
    character
}

/// Convenience: `bootstrap_world` + one character for `player` with `game_id = 1`.
public fun bootstrap_with_character(
    sc: &mut Scenario,
    admin: address,
    player: address,
): Entity {
    bootstrap_world(sc, admin);
    mint_character(sc, admin, player, 1)
}

/// Dispose of a test character the way the world admin would: remove the identity
/// component, then delete the entity. `Entity` has no `drop`, and an entity made
/// in an earlier test transaction can no longer be shared.
public fun destroy_character(sc: &mut Scenario, admin: address, mut character: Entity) {
    test_scenario::next_tx(sc, admin);
    let acl = test_scenario::take_shared<AdminACL>(sc);
    let mut req = identity::uninstall(&mut character, test_scenario::ctx(sc));
    admin_service::verify_admin(&mut req, &acl, test_scenario::ctx(sc));
    character.complete_request(req);
    test_scenario::return_shared(acl);
    destroy_bare_entity(sc, admin, character);
}

/// Delete an entity that carries no components.
public fun destroy_bare_entity(sc: &mut Scenario, admin: address, mut bare: Entity) {
    test_scenario::next_tx(sc, admin);
    let acl = test_scenario::take_shared<AdminACL>(sc);
    let (mut req, ticket) = bare.request_delete();
    admin_service::verify_admin(&mut req, &acl, test_scenario::ctx(sc));
    bare.delete(req, ticket);
    test_scenario::return_shared(acl);
}

/// An entity with no identity component, for negative gate tests.
public fun mint_bare_entity(sc: &mut Scenario, admin: address, game_id: u32): Entity {
    test_scenario::next_tx(sc, admin);
    let mut registry = test_scenario::take_shared<ObjectRegistry>(sc);
    let acl = test_scenario::take_shared<AdminACL>(sc);
    let (mut bare, mut req) = entity::new(&mut registry, (game_id as u64), TEST_TENANT.to_string());
    admin_service::verify_admin(&mut req, &acl, test_scenario::ctx(sc));
    bare.complete_request(req);
    test_scenario::return_shared(registry);
    test_scenario::return_shared(acl);
    bare
}
