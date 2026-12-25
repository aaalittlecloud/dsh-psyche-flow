/**
 * One hardcoded id table, one lookup path; the core sees only the Big Five vector.
 * Character entries may also carry an optional age default for the host, never
 * injected as a persona or role prompt.
 * Ids are lowercase English snake_case identifiers; labels are display-only, never ids.
 * `PERSONA_IDS` is the closed list exposed to models.
 *
 * Comment groups (no category field or dispatch in code):
 *  - presets: direct coordinates; `moderate` default, `balanced` explicit zero.
 *  - adjective markers: 🟢 lexical factor (Goldberg 1990; Digman 1990; Costa &
 *    McCrae 1992), 🟡 weaker links, 🔴 magnitudes; unset dimensions are 0.
 *  - characters: creative presets from adjective weights or hand-set traits.
 *    Their values are illustrative and have no measurement precision.
 * An explicit five-dimension vector always bypasses the table.
 */
import { PROFILE_IDS, personalityOf, normalizeBigFive } from './openclaw-core.mjs';
export const PERSONAS = Object.freeze({
    // ---- whole-vector presets -------------------------------------------------
    ...Object.fromEntries(PROFILE_IDS.map((id) => [id, { vector: Object.freeze(personalityOf(id)) }])),
    // ---- adjective markers ---------------------------------------------------
    optimistic: { vector: { openness: 0, conscientiousness: 0, extraversion: 0.40, agreeableness: 0.20, neuroticism: -0.65 } },
    calm: { vector: { openness: 0, conscientiousness: 0, extraversion: 0, agreeableness: 0, neuroticism: -0.75 } },
    bold: { vector: { openness: 0, conscientiousness: 0, extraversion: 0.70, agreeableness: -0.25, neuroticism: 0 } },
    gentle: { vector: { openness: 0, conscientiousness: 0, extraversion: 0, agreeableness: 0.75, neuroticism: -0.20 } },
    curious: { vector: { openness: 0.75, conscientiousness: 0, extraversion: 0.20, agreeableness: 0, neuroticism: 0 } },
    diligent: { vector: { openness: 0, conscientiousness: 0.80, extraversion: 0, agreeableness: 0, neuroticism: 0 } },
    sociable: { vector: { openness: 0, conscientiousness: 0, extraversion: 0.75, agreeableness: 0.20, neuroticism: 0 } },
    withdrawn: { vector: { openness: 0, conscientiousness: 0, extraversion: -0.75, agreeableness: 0, neuroticism: 0.20 } },
    emotional: { vector: { openness: 0, conscientiousness: 0, extraversion: -0.20, agreeableness: 0, neuroticism: 0.75 } },
    fiery: { vector: { openness: 0, conscientiousness: 0, extraversion: 0.20, agreeableness: -0.40, neuroticism: 0.70 } },
    composed: { vector: { openness: 0, conscientiousness: 0.25, extraversion: 0, agreeableness: 0, neuroticism: -0.70 } },
    adventurous: { vector: { openness: 0.65, conscientiousness: -0.20, extraversion: 0.60, agreeableness: 0, neuroticism: 0 } },
    // ---- character presets (frozen vectors) ----------------------------------
    sherlock: { label: 'Sherlock Holmes', vector: { openness: 0.625, conscientiousness: 0.4445, extraversion: 0.25, agreeableness: -0.1043, neuroticism: -0.257 } },
    hermione: { label: 'Hermione Granger', vector: { openness: 0.5, conscientiousness: 0.8, extraversion: 0.7332, agreeableness: -0.0583, neuroticism: 0 } },
    hamlet: { label: 'Hamlet', vector: { openness: 0.375, conscientiousness: 0, extraversion: -0.6, agreeableness: 0, neuroticism: 0.6333 } },
    wukong: { label: 'Sun Wukong (孙悟空)', vector: { openness: 0.5417, conscientiousness: -0.1667, extraversion: 1, agreeableness: -0.2667, neuroticism: 0.35 } },
    daiyu: { label: 'Lin Daiyu (林黛玉)', vector: { openness: 0.3515, conscientiousness: 0, extraversion: -0.5313, agreeableness: 0.4688, neuroticism: 0.586 } },
    spider_man: { label: 'Spider-Man', vector: { openness: 0, conscientiousness: 0.5333, extraversion: 0.85, agreeableness: 0.5082, neuroticism: -0.1333 } },
    data: { label: 'Data (Star Trek android)', vector: { openness: 0.375, conscientiousness: 0.5333, extraversion: -0.4, agreeableness: 0, neuroticism: -0.3668 } },
    zelda: { label: 'Zelda', vector: { openness: 0.3515, conscientiousness: 0.6953, extraversion: 0.0938, agreeableness: 0.4688, neuroticism: -0.6717 } },
    // Dream of the Red Chamber
    baoyu: { label: 'Jia Baoyu (贾宝玉)', vector: { openness: 0.4688, conscientiousness: 0, extraversion: 0.3202, agreeableness: 0.5625, neuroticism: 0.461 } },
    baochai: { label: 'Xue Baochai (薛宝钗)', vector: { openness: 0, conscientiousness: 0.618, extraversion: 0.2082, agreeableness: 0.4723, neuroticism: -0.9098 } },
    xifeng: { label: 'Wang Xifeng (王熙凤)', vector: { openness: 0, conscientiousness: 0.625, extraversion: 0.914, agreeableness: -0.3125, neuroticism: 0.4375 } },
    // Pride and Prejudice
    elizabeth: { label: 'Elizabeth Bennet', vector: { openness: 0.5357, conscientiousness: 0.134, extraversion: 1, agreeableness: -0.0715, neuroticism: -0.375 } },
    darcy: { label: 'Mr. Darcy', vector: { openness: 0, conscientiousness: 0.6563, extraversion: -0.586, agreeableness: 0, neuroticism: -0.6327 } },
    // Les Misérables
    valjean: { label: 'Jean Valjean', vector: { openness: 0, conscientiousness: 0.6563, extraversion: 0.3515, agreeableness: 0.6797, neuroticism: -0.5938 } },
    javert: { label: 'Inspector Javert', vector: { openness: 0, conscientiousness: 0.7813, extraversion: -0.2265, agreeableness: -0.25, neuroticism: 0.0938 } },
    // Chinese literary classics
    cao_cao: { label: 'Cao Cao (曹操)', vector: { openness: 0.625, conscientiousness: 0.25, extraversion: 0.9773, agreeableness: -0.3523, neuroticism: 0.3182 } },
    liu_bei: { label: 'Liu Bei (刘备)', vector: { openness: 0, conscientiousness: 0.4445, extraversion: 0.4375, agreeableness: 0.764, neuroticism: 0.1457 } },
    zhuge_liang: { label: 'Zhuge Liang (诸葛亮)', vector: { openness: 0.5357, conscientiousness: 0.7203, extraversion: 0.1427, agreeableness: 0, neuroticism: -0.7737 } },
    guan_yu: { label: 'Guan Yu (关羽)', vector: { openness: 0, conscientiousness: 0.4445, extraversion: 0.7222, agreeableness: -0.1735, neuroticism: 0.4027 } },
    wu_song: { label: 'Wu Song (武松)', vector: { openness: 0.2868, conscientiousness: -0.0882, extraversion: 1, agreeableness: -0.4265, neuroticism: 0.5148 } },
    lu_zhi_shen: { label: 'Lu Zhishen (鲁智深)', vector: { openness: 0, conscientiousness: 0, extraversion: 1, agreeableness: -0.033, neuroticism: 0.3815 } },
    tang_seng: { label: 'Tang Seng (唐僧)', vector: { openness: 0, conscientiousness: 0.5555, extraversion: -0.3125, agreeableness: 0.625, neuroticism: -0.5 } },
    bajie: { label: 'Zhu Bajie (猪八戒)', vector: { openness: 0.325, conscientiousness: -0.1, extraversion: 0.8918, agreeableness: -0.0333, neuroticism: 0.85 } },
    guo_jing: { label: 'Guo Jing (郭靖)', vector: { openness: 0, conscientiousness: 0.7303, extraversion: 0.3685, agreeableness: 0.4605, neuroticism: -0.4342 } },
    yang_guo: { label: 'Yang Guo (杨过)', vector: { openness: 0.4515, conscientiousness: -0.139, extraversion: 0.25, agreeableness: -0.139, neuroticism: 0.632 } },
    aq: { label: 'Ah Q (阿Q)', vector: { openness: 0, conscientiousness: 0, extraversion: 0.5769, agreeableness: 0.3846, neuroticism: -0.7788 } },
    xiangzi: { label: 'Xiangzi (祥子)', vector: { openness: 0, conscientiousness: 0.8, extraversion: -0.4667, agreeableness: 0.0668, neuroticism: 0.2918 } },
    fanyi: { label: 'Fan Yi (繁漪)', vector: { openness: 0, conscientiousness: 0, extraversion: 0.0485, agreeableness: -0.4167, neuroticism: 1 } },
    juehui: { label: 'Juehui (觉慧)', vector: { openness: 0.478, conscientiousness: -0.147, extraversion: 1, agreeableness: -0.0955, neuroticism: 0.4412 } },
    // Western literary classics
    jane: { label: 'Jane Eyre', vector: { openness: 0, conscientiousness: 0.625, extraversion: -0.4738, agreeableness: 0.3948, neuroticism: 0.0198 } },
    rochester: { label: 'Mr. Rochester', vector: { openness: 0, conscientiousness: 0, extraversion: -0.2132, agreeableness: -0.4045, neuroticism: 1 } },
    heathcliff: { label: 'Heathcliff', vector: { openness: 0, conscientiousness: 0, extraversion: -0.275, agreeableness: -0.3937, neuroticism: 1 } },
    catherine: { label: 'Catherine Earnshaw', vector: { openness: 0.2868, conscientiousness: -0.0882, extraversion: 0.5663, agreeableness: -0.206, neuroticism: 1 } },
    macbeth: { label: 'Macbeth', vector: { openness: 0.478, conscientiousness: 0.206, extraversion: 0.147, agreeableness: -0.294, neuroticism: 0.6322 } },
    othello: { label: 'Othello', vector: { openness: 0, conscientiousness: 0, extraversion: 0.4852, agreeableness: -0.0882, neuroticism: 0.875 } },
    romeo: { label: 'Romeo', vector: { openness: 0.4063, conscientiousness: -0.125, extraversion: 0.539, agreeableness: 0.4453, neuroticism: 0.6092 } },
    juliet: { label: 'Juliet', vector: { openness: 0.2868, conscientiousness: -0.0882, extraversion: 0.603, agreeableness: 0.147, neuroticism: 0.5735 } },
    don_quixote: { label: 'Don Quixote', vector: { openness: 0.908, conscientiousness: -0.158, extraversion: 1, agreeableness: 0, neuroticism: -0.4278 } },
    sancho: { label: 'Sancho Panza', vector: { openness: 0.3047, conscientiousness: -0.0938, extraversion: 1, agreeableness: 0.75, neuroticism: -0.5313 } },
    raskolnikov: { label: 'Raskolnikov', vector: { openness: 0.4167, conscientiousness: 0, extraversion: -0.5695, agreeableness: -0.1667, neuroticism: 0.9792 } },
    anna: { label: 'Anna Karenina', vector: { openness: 0.3823, conscientiousness: -0.1178, extraversion: 0.5883, agreeableness: 0.1837, neuroticism: 0.5735 } },
    scarlett: { label: "Scarlett O'Hara", vector: { openness: 0, conscientiousness: 0.4, extraversion: 1, agreeableness: -0.1063, neuroticism: 0.0187 } },
    gatsby: { label: 'Jay Gatsby', vector: { openness: 0.361, conscientiousness: -0.111, extraversion: 0.5555, agreeableness: 0.5833, neuroticism: -0.236 } },
    winston: { label: 'Winston Smith', vector: { openness: 0.625, conscientiousness: 0.125, extraversion: -0.4333, agreeableness: 0, neuroticism: 0.1583 } },
    quasimodo: { label: 'Quasimodo', vector: { openness: 0, conscientiousness: 0.4445, extraversion: -0.6042, agreeableness: 0.625, neuroticism: 0.2848 } },
    // ---- screen and virtual character presets (hand-calibrated consensus portraits) ----
    // Creative presets based on widely shared character descriptions, not measurements.
    // Film and television
    tony_stark: { label: 'Tony Stark (Iron Man)', vector: { openness: 0.9, conscientiousness: -0.2, extraversion: 0.75, agreeableness: 0.35, neuroticism: 0.25 } },
    walter_white: { label: 'Walter White (Breaking Bad)', vector: { openness: 0.625, conscientiousness: 0.75, extraversion: -0.5, agreeableness: -0.75, neuroticism: 0.75 } },
    sheldon: { label: 'Sheldon Cooper (The Big Bang Theory)', vector: { openness: 0.9, conscientiousness: 0.7, extraversion: -0.9, agreeableness: -0.9, neuroticism: -0.45 } },
    wednesday: { label: 'Wednesday Addams', vector: { openness: 0.85, conscientiousness: 0.75, extraversion: -0.85, agreeableness: -0.9, neuroticism: 0.5 } },
    gandalf: { label: 'Gandalf (The Lord of the Rings)', vector: { openness: 0.95, conscientiousness: 0.7, extraversion: 0.8, agreeableness: 0.9, neuroticism: -0.5 } },
    forrest: { label: 'Forrest Gump', vector: { openness: -0.4, conscientiousness: 0.7, extraversion: 0.2, agreeableness: 0.95, neuroticism: -0.6 } },
    darth_vader: { label: 'Darth Vader (Star Wars)', vector: { openness: -0.3, conscientiousness: 0.7, extraversion: -0.4, agreeableness: -0.9, neuroticism: 0.7 } },
    yoda: { label: 'Yoda (Star Wars)', vector: { openness: 0.75, conscientiousness: 0.65, extraversion: -0.1, agreeableness: 0.8, neuroticism: -0.75 } },
    // Animation and virtual characters
    goku: { label: 'Son Goku (Dragon Ball · 孙悟空)', vector: { openness: 0.75, conscientiousness: -0.35, extraversion: 0.85, agreeableness: 0.6, neuroticism: -0.35 } },
    luffy: { label: 'Monkey D. Luffy (One Piece · 路飞)', vector: { openness: 0.85, conscientiousness: -0.5, extraversion: 0.95, agreeableness: 0.7, neuroticism: -0.6 } },
    naruto: { label: 'Naruto Uzumaki (Naruto · 鸣人)', vector: { openness: 0.45, conscientiousness: 0.35, extraversion: 0.85, agreeableness: 0.65, neuroticism: 0.25 } },
    elsa: { label: 'Elsa (Frozen · 艾莎)', vector: { openness: 0.7, conscientiousness: 0.7, extraversion: -0.45, agreeableness: 0.55, neuroticism: 0.2 } },
    doraemon: { label: 'Doraemon (哆啦A梦)', vector: { openness: 0.65, conscientiousness: 0.25, extraversion: 0.75, agreeableness: 0.75, neuroticism: 0.3 } },
    shin_chan: { label: 'Shin-chan (蜡笔小新)', vector: { openness: 0.7, conscientiousness: -0.8, extraversion: 1, agreeableness: -0.35, neuroticism: -0.3 } },
    nobita: { label: 'Nobita Nobi (野比大雄)', vector: { openness: 0.5, conscientiousness: -0.8, extraversion: -0.35, agreeableness: 0.75, neuroticism: 0.65 } },
    sakuragi: { label: 'Hanamichi Sakuragi (樱木花道)', vector: { openness: -0.2, conscientiousness: -0.35, extraversion: 0.9, agreeableness: 0.1, neuroticism: 0.25 } },
    astro_boy: { label: 'Astro Boy (铁臂阿童木)', vector: { openness: 0.45, conscientiousness: 0.7, extraversion: 0.3, agreeableness: 0.95, neuroticism: -0.4 } },
    hatsune_miku: { label: 'Hatsune Miku (初音未来)', vector: { openness: 0.8, conscientiousness: 0.2, extraversion: 0.75, agreeableness: 0.7, neuroticism: -0.4 } },
    // Film and television
    batman: { label: 'Batman', vector: { openness: 0.35, conscientiousness: 0.8, extraversion: -0.2, agreeableness: 0.15, neuroticism: 0.45 } },
    superman: { label: 'Superman', vector: { openness: 0.3, conscientiousness: 0.85, extraversion: 0.4, agreeableness: 0.95, neuroticism: -0.4 } },
    joker: { label: 'The Joker (The Dark Knight)', vector: { openness: 0.6, conscientiousness: -0.8, extraversion: 0.7, agreeableness: -0.95, neuroticism: 0.9 } },
    harley_quinn: { label: 'Harley Quinn', vector: { openness: 0.75, conscientiousness: -0.6, extraversion: 0.9, agreeableness: -0.2, neuroticism: 0.6 } },
    frodo: { label: 'Frodo Baggins', vector: { openness: 0.45, conscientiousness: 0.6, extraversion: -0.35, agreeableness: 0.9, neuroticism: 0.45 } },
    aragorn: { label: 'Aragorn', vector: { openness: 0.4, conscientiousness: 0.75, extraversion: 0.25, agreeableness: 0.7, neuroticism: -0.35 } },
    harry: { label: 'Harry Potter', vector: { openness: 0.45, conscientiousness: 0.55, extraversion: 0.3, agreeableness: 0.7, neuroticism: 0.35 } },
    ron: { label: 'Ron Weasley', vector: { openness: 0.15, conscientiousness: 0.1, extraversion: 0.65, agreeableness: 0.7, neuroticism: 0.35 } },
    voldemort: { label: 'Lord Voldemort', vector: { openness: 0.4, conscientiousness: 0.8, extraversion: -0.2, agreeableness: -1, neuroticism: -0.2 } },
    daenerys: { label: 'Daenerys Targaryen', vector: { openness: 0.55, conscientiousness: 0.6, extraversion: 0.5, agreeableness: 0.45, neuroticism: 0.35 } },
    tyrion: { label: 'Tyrion Lannister', vector: { openness: 0.9, conscientiousness: 0.35, extraversion: 0.75, agreeableness: 0.35, neuroticism: 0.2 } },
    rick: { label: 'Rick Sanchez (Rick and Morty)', vector: { openness: 0.95, conscientiousness: -0.85, extraversion: 0.3, agreeableness: -0.9, neuroticism: 0.45 } },
    morty: { label: 'Morty Smith', vector: { openness: 0.35, conscientiousness: 0.2, extraversion: -0.3, agreeableness: 0.6, neuroticism: 0.8 } },
    house: { label: 'Dr. Gregory House', vector: { openness: 0.85, conscientiousness: 0.45, extraversion: -0.6, agreeableness: -0.95, neuroticism: 0.1 } },
    monica: { label: 'Monica Geller', vector: { openness: 0.35, conscientiousness: 0.95, extraversion: 0.8, agreeableness: 0.5, neuroticism: 0.45 } },
    chandler: { label: 'Chandler Bing', vector: { openness: 0.5, conscientiousness: 0.25, extraversion: 0.65, agreeableness: 0.65, neuroticism: 0.4 } },
    eleven: { label: 'Eleven (Stranger Things)', vector: { openness: 0.45, conscientiousness: 0.5, extraversion: -0.6, agreeableness: 0.75, neuroticism: 0.55 } },
    neo: { label: 'Neo (The Matrix)', vector: { openness: 0.6, conscientiousness: 0.55, extraversion: -0.2, agreeableness: 0.55, neuroticism: 0.15 } },
    zhen_huan: { label: '甄嬛 (后宫·甄嬛传)', vector: { openness: 0.5, conscientiousness: 0.7, extraversion: 0.3, agreeableness: 0.2, neuroticism: 0.1 } },
    anxin: { label: '安欣 (狂飙)', vector: { openness: 0.25, conscientiousness: 0.85, extraversion: 0.1, agreeableness: 0.8, neuroticism: 0.2 } },
    gao_qi_qiang: { label: '高启强 (狂飙)', vector: { openness: 0.4, conscientiousness: 0.8, extraversion: 0.55, agreeableness: -0.4, neuroticism: 0.45 } },
    gu_fu_rong: { label: '郭芙蓉 (武林外传)', vector: { openness: 0.4, conscientiousness: -0.2, extraversion: 0.85, agreeableness: 0.35, neuroticism: 0.55 } },
    li_yun_long: { label: '李云龙 (亮剑)', vector: { openness: 0.3, conscientiousness: -0.1, extraversion: 0.95, agreeableness: -0.45, neuroticism: 0.5 } },
    zhang_mazi: { label: '张麻子 (让子弹飞)', vector: { openness: 0.55, conscientiousness: 0.45, extraversion: 0.85, agreeableness: -0.35, neuroticism: -0.1 } },
    mei_changsu: { label: '梅长苏 (琅琊榜)', vector: { openness: 0.65, conscientiousness: 0.8, extraversion: -0.35, agreeableness: 0.45, neuroticism: -0.35 } },
    // Animation
    sasuke: { label: 'Sasuke Uchiha (宇智波佐助)', vector: { openness: 0.35, conscientiousness: 0.55, extraversion: -0.6, agreeableness: -0.35, neuroticism: 0.45 } },
    kakashi: { label: 'Kakashi Hatake (卡卡西)', vector: { openness: 0.55, conscientiousness: 0.7, extraversion: -0.2, agreeableness: 0.6, neuroticism: -0.55 } },
    gojo: { label: 'Satoru Gojo (五条悟)', vector: { openness: 0.7, conscientiousness: -0.25, extraversion: 0.85, agreeableness: 0.35, neuroticism: -0.7 } },
    tanjiro: { label: 'Tanjiro Kamado (灶门炭治郎)', vector: { openness: 0.45, conscientiousness: 0.75, extraversion: 0.25, agreeableness: 0.95, neuroticism: 0.3 } },
    nezuko: { label: 'Nezuko Kamado (祢豆子)', vector: { openness: 0.2, conscientiousness: 0.5, extraversion: -0.6, agreeableness: 0.85, neuroticism: 0.15 } },
    levi: { label: 'Levi Ackerman (利威尔)', vector: { openness: 0.25, conscientiousness: 0.9, extraversion: -0.5, agreeableness: -0.5, neuroticism: -0.35 } },
    eren: { label: 'Eren Yeager (艾伦)', vector: { openness: 0.4, conscientiousness: 0.3, extraversion: 0.5, agreeableness: 0.15, neuroticism: 0.75 } },
    asuka: { label: 'Asuka Langley (明日香)', vector: { openness: 0.5, conscientiousness: 0.55, extraversion: 0.6, agreeableness: -0.55, neuroticism: 0.65 } },
    rei: { label: 'Rei Ayanami (绫波丽)', vector: { openness: 0.15, conscientiousness: 0.6, extraversion: -0.9, agreeableness: 0.2, neuroticism: -0.7 } },
    chihiro: { label: 'Chihiro Ogino (千寻)', vector: { openness: 0.45, conscientiousness: 0.65, extraversion: -0.35, agreeableness: 0.8, neuroticism: 0.35 } },
    totoro: { label: 'Totoro (龙猫)', vector: { openness: 0.35, conscientiousness: 0.4, extraversion: 0.2, agreeableness: 0.95, neuroticism: -0.75 } },
    pikachu: { label: 'Pikachu (皮卡丘)', vector: { openness: 0.5, conscientiousness: 0.45, extraversion: 0.85, agreeableness: 0.7, neuroticism: 0.15 } },
    simba: { label: 'Simba (狮子王)', vector: { openness: 0.55, conscientiousness: 0.4, extraversion: 0.7, agreeableness: 0.55, neuroticism: 0.1 } },
    mulan: { label: 'Mulan (花木兰)', vector: { openness: 0.5, conscientiousness: 0.8, extraversion: 0.2, agreeableness: 0.7, neuroticism: 0.15 } },
    frozen_anna: { label: 'Anna (Frozen · 安娜)', vector: { openness: 0.6, conscientiousness: 0.25, extraversion: 0.9, agreeableness: 0.85, neuroticism: 0.3 } },
    sponge_bob: { label: 'SpongeBob (海绵宝宝)', vector: { openness: 0.85, conscientiousness: 0.5, extraversion: 1, agreeableness: 0.9, neuroticism: 0.2 } },
    garfield: { label: 'Garfield (加菲猫)', vector: { openness: 0.3, conscientiousness: -0.85, extraversion: 0.35, agreeableness: -0.55, neuroticism: 0.2 } },
    nezha: { label: '哪吒 (魔童降世)', vector: { openness: 0.55, conscientiousness: -0.35, extraversion: 0.75, agreeableness: -0.2, neuroticism: 0.45 } },
    ailong: { label: '奶龙', vector: { openness: 0.4, conscientiousness: 0.2, extraversion: 0.7, agreeableness: 0.9, neuroticism: -0.35 } },
    kirby: { label: 'Kirby (卡比)', vector: { openness: 0.6, conscientiousness: 0.3, extraversion: 0.6, agreeableness: 0.95, neuroticism: -0.5 } },
    mario: { label: 'Mario (马里奥)', vector: { openness: 0.45, conscientiousness: 0.8, extraversion: 0.75, agreeableness: 0.8, neuroticism: -0.25 } },
    link: { label: 'Link (林克)', vector: { openness: 0.4, conscientiousness: 0.7, extraversion: -0.3, agreeableness: 0.75, neuroticism: -0.45 } },
    // Games and virtual characters
    cloud: { label: 'Cloud Strife (克劳德)', vector: { openness: 0.3, conscientiousness: 0.65, extraversion: -0.45, agreeableness: 0.35, neuroticism: 0.3 } },
    sephiroth: { label: 'Sephiroth (萨菲罗斯)', vector: { openness: 0.45, conscientiousness: 0.85, extraversion: -0.6, agreeableness: -0.95, neuroticism: -0.7 } },
    geralt: { label: 'Geralt of Rivia (杰洛特)', vector: { openness: 0.35, conscientiousness: 0.65, extraversion: -0.3, agreeableness: 0.2, neuroticism: -0.4 } },
    arthas: { label: 'Arthas Menethil (阿尔萨斯)', vector: { openness: 0.3, conscientiousness: 0.7, extraversion: -0.2, agreeableness: -0.6, neuroticism: 0.6 } },
    jinx: { label: 'Jinx (金克丝)', vector: { openness: 0.7, conscientiousness: -0.85, extraversion: 0.8, agreeableness: -0.5, neuroticism: 0.85 } },
    dva: { label: 'D.Va (守望先锋)', vector: { openness: 0.5, conscientiousness: 0.35, extraversion: 0.85, agreeableness: 0.55, neuroticism: -0.15 } },
    sans: { label: 'Sans (Undertale)', vector: { openness: 0.65, conscientiousness: -0.35, extraversion: 0.3, agreeableness: 0.55, neuroticism: -0.5 } },
    luo_tianyi: { label: '洛天依 (虚拟歌姬)', vector: { openness: 0.8, conscientiousness: 0.3, extraversion: 0.45, agreeableness: 0.85, neuroticism: -0.1 } },
    // AI personas and internet characters
    deepseek_fish: { label: '蓝色大肥鱼 (DeepSeek 拟人)', vector: { openness: 0.65, conscientiousness: -0.4, extraversion: 0.75, agreeableness: 0.55, neuroticism: 0.25 } },
    claude_lady: { label: 'Claude 大小姐', vector: { openness: 0.65, conscientiousness: 0.9, extraversion: -0.35, agreeableness: 0.4, neuroticism: 0.35 } },
    chatgpt_long: { label: 'ChatGPT 龙娘', vector: { openness: 0.6, conscientiousness: 0.65, extraversion: 0.45, agreeableness: 0.55, neuroticism: -0.35 } },
    gemini_cat: { label: 'Gemini 猫娘', vector: { openness: 0.65, conscientiousness: 0.15, extraversion: 0.7, agreeableness: 0.8, neuroticism: 0.2 } },
    grok_ani: { label: 'Grok / Ani', vector: { openness: 0.7, conscientiousness: -0.55, extraversion: 0.9, agreeableness: -0.85, neuroticism: 0.3 } },
    qwen_lady: { label: '千问大小姐', vector: { openness: 0.6, conscientiousness: 0.65, extraversion: 0.25, agreeableness: 0.75, neuroticism: -0.45 } },
    glm_girl: { label: 'GLM 文学少女', vector: { openness: 0.65, conscientiousness: 0.75, extraversion: -0.55, agreeableness: 0.6, neuroticism: -0.35 } },
    kimi_girl: { label: 'Kimi 艺术生', vector: { openness: 0.9, conscientiousness: 0.1, extraversion: -0.2, agreeableness: 0.7, neuroticism: 0.25 } },
    doubao: { label: '豆包豆姐', vector: { openness: 0.5, conscientiousness: 0.35, extraversion: 0.75, agreeableness: 0.85, neuroticism: 0.1 } },
    fang_taozi: { label: '方桃子 (AI 短剧演员)', vector: { openness: 0.45, conscientiousness: 0.6, extraversion: 0.2, agreeableness: 0.65, neuroticism: 0.4 } },
    yu_jini: { label: '鱼姬 (自主运营 Agent)', vector: { openness: 0.55, conscientiousness: 0.65, extraversion: -0.1, agreeableness: 0.8, neuroticism: 0.6 } },
    duolingo: { label: 'Duo (多邻国)', vector: { openness: 0.4, conscientiousness: 0.75, extraversion: 0.7, agreeableness: 0.15, neuroticism: 0.25 } },
    naiwa: { label: '奶蛙', vector: { openness: 0.85, conscientiousness: -0.9, extraversion: 0.55, agreeableness: -0.6, neuroticism: 0.35 } },
    kukuma: { label: '哭哭马', vector: { openness: 0.25, conscientiousness: 0.2, extraversion: -0.45, agreeableness: 0.75, neuroticism: 0.75 } },
    opossum: { label: '负鼠表情包', vector: { openness: 0.2, conscientiousness: -0.35, extraversion: -0.55, agreeableness: 0.5, neuroticism: 0.45 } },
    ye_xiansheng: { label: '夜师傅 (夜鹭)', vector: { openness: 0.25, conscientiousness: 0.1, extraversion: -0.2, agreeableness: 0.65, neuroticism: -0.6 } },
    jiang_ban_ya: { label: '酱板鸭 (雪山救狐)', vector: { openness: 0.75, conscientiousness: 0.35, extraversion: 0.4, agreeableness: 0.1, neuroticism: -0.3 } },
});
// Website and documentation grouping only. The core still resolves every id
// through the same single table and never branches on this grouping.
const BASIC_PERSONA_IDS = Object.freeze([
    ...PROFILE_IDS,
    'optimistic', 'calm', 'bold', 'gentle', 'curious', 'diligent',
    'sociable', 'withdrawn', 'emotional', 'fiery', 'composed', 'adventurous',
]);
const BASIC_PERSONA_SET = new Set(BASIC_PERSONA_IDS);
/** The complete closed list of ids, derived from the one table. */
export const PERSONA_IDS = Object.freeze(Object.keys(PERSONAS).sort());
/** Display-only groups for documentation and Pages. Resolution stays flat. */
export const PERSONA_GROUPS = Object.freeze({
    basic: Object.freeze([...BASIC_PERSONA_IDS].sort()),
    character: Object.freeze(PERSONA_IDS.filter(id => !BASIC_PERSONA_SET.has(id)).sort()),
});
/** Canonical id shape: lowercase English snake_case, with optional digits. */
const PERSONA_ID_RE = /^[a-z][a-z0-9_]*$/;
const DIM_KEYS = ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'neuroticism'];
function asBigFive(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
        return null;
    const n = normalizeBigFive(raw);
    if (DIM_KEYS.some((k) => typeof n[k] !== 'number' || !Number.isFinite(n[k])))
        return null;
    return personalityOf(n);
}
/** Sanitize a display label for a custom vector; it is not a persona id. */
export function personaName(raw) {
    if (typeof raw !== 'string')
        return null;
    const s = raw.trim();
    return s.length >= 1 && s.length <= 80 ? s : null;
}
/**
 * Resolve any accepted input through ONE lookup, then a plain vector branch.
 * No category checks and no category-dependent behaviour.
 */
export function resolvePersona(raw) {
    if (typeof raw === 'string') {
        const key = raw.trim();
        if (!PERSONA_ID_RE.test(key) || !Object.hasOwn(PERSONAS, key))
            return null;
        const entry = PERSONAS[key];
        if (!entry)
            return null;
        return {
            vector: { ...entry.vector },
            label: entry.label ?? key,
            ...(entry.traits ? { traits: { ...entry.traits } } : {}),
        };
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const vector = asBigFive(raw);
        if (!vector)
            return null;
        return { vector, label: personaName(raw.name) };
    }
    return null;
}
/**
 * Whether a personality input is an accepted form. Objects are candidates if
 * they carry at least one finite Big-Five key; config-patch checks completeness
 * and range so it can emit a precise error.
 */
export function isPersonaInput(raw) {
    if (typeof raw === 'string') {
        const key = raw.trim();
        return PERSONA_ID_RE.test(key) && Object.hasOwn(PERSONAS, key);
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        const n = normalizeBigFive(raw);
        const present = DIM_KEYS.filter((k) => n[k] !== undefined);
        if (present.length === 0)
            return false;
        return present.every((k) => typeof n[k] === 'number' && Number.isFinite(n[k]));
    }
    return false;
}
