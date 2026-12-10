-- Rückweg: alle Funktionen von App und Geräten entfernen. Daten bleiben erhalten.
begin;
drop function
  hans.device_report(uuid, text, jsonb),
  hans.json_num(jsonb, text, numeric, numeric),
  hans.admin_device_status(),
  hans.admin_register_device(text, text),
  hans.remove_device(uuid),
  hans.update_device(uuid, text, boolean),
  hans.claim_device(text, uuid, text, boolean),
  hans.delete_my_account(),
  hans.leave_household(uuid),
  hans.remove_member(uuid, uuid),
  hans.redeem_invite(text),
  hans.revoke_invite(uuid),
  hans.create_invite(uuid, text),
  hans.set_weather_place(uuid, text, double precision, double precision),
  hans.rename_household(uuid, text),
  hans.create_household(text),
  hans.code_failed(),
  hans.code_wait(),
  hans.require_admin(),
  hans.require_owner(uuid),
  hans.clean_name(text),
  hans.clean_code(text),
  hans.new_pair_code(),
  hans.new_secret(),
  hans.sha256_hex(text);
notify pgrst, 'reload schema';
commit;
