"""Das Hans-Panel: Einrichtung per Bluetooth, Bild vom Server, eigene Meldung, signierte Updates.

Die Entscheidungen stehen in core.cpp und update.cpp (Tests: test/test.sh), der Ablauf in
panel.cpp. ESPHomes wifi, api, ota und http_request werden bewusst nicht benutzt.
"""

import re

import esphome.codegen as cg
from esphome.components import display, font, runtime_image, sensor
from esphome.components.adc.sensor import ADCSensor
from esphome.components.esp32 import (
    add_idf_sdkconfig_option,
    include_builtin_idf_component,
    require_full_certificate_bundle,
)
from esphome.components.sht4x.sensor import SHT4XComponent
import esphome.config_validation as cv
from esphome.const import CONF_ID, CONF_PROJECT, CONF_VERSION
from esphome.core import CORE

DEPENDENCIES = ["esp32", "psram", "display", "font"]
AUTO_LOAD = ["runtime_image"]

HansPanel = cg.esphome_ns.namespace("hans_panel").class_("HansPanel", cg.Component)


def server(value):
    """Nur https und nur der Server: Pfade hängt die Firmware selbst an."""
    value = cv.string_strict(value)
    if not re.fullmatch(r"https://[a-z0-9.-]+(:\d+)?", value):
        raise cv.Invalid("Adresse wie https://beispiel.de, ohne Pfad und ohne Schrägstrich am Ende")
    return value


def hardware(value):
    value = cv.string_strict(value)
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,20}", value):
        raise cv.Invalid("Höchstens 20 Zeichen: Buchstaben, Ziffern, Punkt, Strich")
    return value


CONFIG_SCHEMA = cv.Schema(
    {
        cv.GenerateID(): cv.declare_id(HansPanel),
        cv.Required("image_url"): server,
        cv.Required("device_url"): server,
        cv.Required("hardware"): hardware,
        cv.Required("display_id"): cv.use_id(display.Display),
        cv.Required("climate_id"): cv.use_id(SHT4XComponent),
        cv.Required("temperature_id"): cv.use_id(sensor.Sensor),
        cv.Required("humidity_id"): cv.use_id(sensor.Sensor),
        cv.Required("battery_id"): cv.use_id(ADCSensor),
        cv.Required("name_font"): cv.use_id(font.Font),
        cv.Required("title_font"): cv.use_id(font.Font),
        cv.Required("text_font"): cv.use_id(font.Font),
    }
).extend(cv.COMPONENT_SCHEMA)


async def to_code(config):
    var = cg.new_Pvariable(config[CONF_ID])
    await cg.register_component(var, config)

    async def ref(key):
        return await cg.get_variable(config[key])

    cg.add(var.set_display(await ref("display_id")))
    cg.add(var.set_climate(await ref("climate_id"), await ref("temperature_id"), await ref("humidity_id")))
    cg.add(var.set_battery(await ref("battery_id")))
    cg.add(var.set_fonts(await ref("name_font"), await ref("title_font"), await ref("text_font")))
    cg.add(var.set_servers(config["image_url"], config["device_url"]))
    cg.add(var.set_hardware(config["hardware"]))
    runtime_image.enable_format("PNG")

    for name in ("protocomm", "wifi_provisioning", "esp_http_client"):
        include_builtin_idf_component(name)

    # Bluetooth nur für die Einrichtung
    add_idf_sdkconfig_option("CONFIG_BT_ENABLED", True)
    add_idf_sdkconfig_option("CONFIG_BT_BLUEDROID_ENABLED", False)
    add_idf_sdkconfig_option("CONFIG_BT_NIMBLE_ENABLED", True)
    add_idf_sdkconfig_option("CONFIG_BT_NIMBLE_HOST_TASK_STACK_SIZE", 6144)
    add_idf_sdkconfig_option("CONFIG_ESP_PROTOCOMM_SUPPORT_SECURITY_VERSION_1", True)

    # Zertifikate prüfen, Puffer dafür ins PSRAM
    require_full_certificate_bundle()
    add_idf_sdkconfig_option("CONFIG_MBEDTLS_CERTIFICATE_BUNDLE", True)
    add_idf_sdkconfig_option("CONFIG_MBEDTLS_EXTERNAL_MEM_ALLOC", True)

    # Rückfall auf die alte Firmware. ESPHome schaltet ihn ohne seine eigene ota-Komponente ab und
    # bestätigt dann jedes neue Image sofort beim Start. Beides muss gesetzt sein.
    add_idf_sdkconfig_option("CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE", True)
    cg.add_define("USE_OTA_ROLLBACK")

    # Die Version steht im Image, damit Panel und release.sh sie prüfen können
    add_idf_sdkconfig_option("CONFIG_APP_PROJECT_VER_FROM_CONFIG", True)
    add_idf_sdkconfig_option("CONFIG_APP_PROJECT_VER", CORE.config["esphome"][CONF_PROJECT][CONF_VERSION])
