(() => {
  const directory = new URL("../../../assets/video/", document.currentScript.src);
  const clips = {
    C05: "door_approach",
    C02: "door_knock",
    C03: "door_speech",
    D10: "door_open",
    E09: "npc_calm_idle",
    E03: "npc_calm_speech",
    blink: "npc_blink",
    E04: "npc_angry_onset",
    E10: "npc_angry_idle",
    E06: "npc_angry_speech",
    E11: "npc_scared_idle",
    E12: "npc_scared_speech",
    E07: "end_paid",
    E08: "end_paid_angry",
    C07: "end_police",
    E05: "end_kicked",
    F01: "end_fight",
    transfer: "hospital_transfer",
    ward: "hospital_wakeup",
    attack: "npc_attack",
    slammed: "end_slammed",
    I01: "collection_receipt",
  };
  window.visitMedia = Object.fromEntries(
    Object.entries(clips).map(([id, name]) => [id, new URL(name + ".mp4", directory).href])
  );
})();
