import hunterIcon from '../editor/assets/class-hunter.svg';
import titanIcon from '../editor/assets/class-titan.svg';
import warlockIcon from '../editor/assets/class-warlock.svg';
import { movement } from './data';

/** An icon to draw beside a name. A `mask` icon is a one-color glyph filled with the text color. */
export interface Icon {
    src: string;
    mask?: boolean;
}

const CDN = 'https://www.bungie.net/common/destiny2_content/icons/';

/**
 * Icon files on Bungie's static CDN, keyed by Manifest hash: each is the `displayProperties.icon`
 * of the ability, aspect, Exotic, mod, fragment, perk, or weapon with that hash. A partner app
 * reads the same paths from its own copy of the Manifest; this page ships only the ones it shows.
 */
const iconFiles: Record<number, string> = {
    // Melee abilities
    852252788: 'c05584046992239cbbd0d319228058b8.jpg', // Hammer Strike
    852252789: '2db60293ac428ae066a5bb2fed04f6e7.jpg', // Throwing Hammer
    1139822080: '5f6ac1ed35c8bc852230121ea67a07d7.jpg', // Phantom Surge
    1139822081: 'df5d0a9f49f37de0cb781b8d2fd70516.jpg', // Snare Bomb
    1232050830: '5539f0c752919a84714366dcb3fe6893.jpg', // Ball Lightning
    1232050831: 'f07bbec19064eec2de3d02e3b700cfc2.jpg', // Chain Lightning
    1341767667: 'd4dbdba1bbc4f102f865b14dc2ec186f.png', // Withering Blade
    1470370538: 'e9dee44a01ea409afe80a939b6341843.jpg', // Incinerator Snap
    1470370539: 'fb42651d89b71d2ca952f593c09b1448.jpg', // Celestial Fire
    1680616210: '46620e1f142778a0d429be7a12c39f21.png', // Threaded Spike
    1980796560: '18ba97e43f603ca3cbc1507255992d39.jpg', // Shield Throw - Prismatic
    1980796561: '1f34b1d2eb5377ac68346cb42db6f008.png', // Shiver Strike - Prismatic
    1980796562: 'c05584046992239cbbd0d319228058b8.jpg', // Hammer Strike - Prismatic
    1980796563: '45e77f67fbb1e12c36972cd923f7b9e0.jpg', // Thunderclap - Prismatic
    1980796564: '7cccab938e8218821aed5d76740f61e9.png', // Frenzied Blade - Prismatic
    2028772231: '1f34b1d2eb5377ac68346cb42db6f008.png', // Shiver Strike
    2299867342: 'afd8d014a0cf2e76a73172beae7ef0ee.jpg', // Pocket Singularity
    2307689415: 'e996524beb9d4371b1adc1212a6accdf.png', // Arcane Needle
    2543177538: 'f77faacb093918106f28b2b49e168264.png', // Penumbral Blast
    2657901002: '46620e1f142778a0d429be7a12c39f21.png', // Threaded Spike - Prismatic
    2657901004: 'd9607f7db9d1f53b16af6ee6f6bcb428.jpg', // Knife Trick - Prismatic
    2657901005: 'a7ff3045c06a03649199c6b8e185d7a3.jpg', // Combination Blow - Prismatic
    2657901006: 'd4dbdba1bbc4f102f865b14dc2ec186f.png', // Withering Blade - Prismatic
    2657901007: 'df5d0a9f49f37de0cb781b8d2fd70516.jpg', // Snare Bomb - Prismatic
    2708585276: 'c9e36caa03cdb0d8dfcacc57f0e01938.jpg', // Ballistic Slam
    2708585277: 'ef72ed2a57e2cf3405e72b93f2218e50.jpg', // Seismic Strike
    2708585279: '45e77f67fbb1e12c36972cd923f7b9e0.jpg', // Thunderclap
    2716335210: '0ac85c928868a34d47dba95dcff2da2a.jpg', // Disorienting Blow
    2716335211: 'a7ff3045c06a03649199c6b8e185d7a3.jpg', // Combination Blow
    3644045867: 'f77faacb093918106f28b2b49e168264.png', // Penumbral Blast - Prismatic
    3644045868: 'f07bbec19064eec2de3d02e3b700cfc2.jpg', // Chain Lightning - Prismatic
    3644045869: 'e9dee44a01ea409afe80a939b6341843.jpg', // Incinerator Snap - Prismatic
    3644045870: 'afd8d014a0cf2e76a73172beae7ef0ee.jpg', // Pocket Singularity - Prismatic
    3644045871: 'e996524beb9d4371b1adc1212a6accdf.png', // Arcane Needle - Prismatic
    4016776972: 'd9607f7db9d1f53b16af6ee6f6bcb428.jpg', // Knife Trick
    4016776973: '3616d8241a759780586c0869fa1b3d1e.jpg', // Proximity Explosive Knife
    4016776974: 'c267da37ac94e991cf3ac943c2aa6601.jpg', // Lightweight Knife
    4016776975: '5875031ec666d94d7358a0c7d3a1191f.jpg', // Weighted Throwing Knife
    4094417246: '7cccab938e8218821aed5d76740f61e9.png', // Frenzied Blade
    4220332374: '18ba97e43f603ca3cbc1507255992d39.jpg', // Shield Throw
    4220332375: '7a7f502312a1217de5b76e416fb85677.jpg', // Shield Bash
    // Melee overrides
    171695625: '76cac5fbab0144f75832a21c50abb96f.jpg', // Claws of Ahamkara
    183430247: '569a1a4cbdd7a014159ebdf304c8a9b5.png', // Spirit of the Claw - Exotic Class Item Perk
    1563930741: 'cc2ac1ffdba3d5dc32afdaef4b002505.png', // Howl of the Storm - Stasis Aspect
    1616346845: 'c1740d829e62afc40a9e57af4e3cad4c.png', // Prismatic Titan - Subclass
    3893112950: '652406349e99e3db0c3198f78af4eeae.png', // Prismatic Warlock - Subclass
    3642110725: 'dac0f107efc0dc9c887ffef83fc1bf62.jpg', // Ophidia Spathe
    4157369212: 'e276ddbfe120ed49c38f24a5390143e1.jpg', // Wishful Ignorance
    4255001288: '9b5e31b72b4c2b7061a7857eba7f8863.jpg', // Omnioculus
    4268030601: '5c2dbf43518ab15f556b39bbaac0122b.jpg', // Second Chance
    4282591831: 'fab506e62fa4f188bfe2fb6d56b39614.png', // Prismatic Hunter - Subclass
    // Grenade abilities
    1399216: '5ed90305d6131582eb76abd99c487826.png', // Duskfield Grenade
    1399217: '08b4d8632636f78c57425b844d7b42e4.png', // Glacier Grenade
    1399218: '4017951cb20f7e81158b062f74af1cd2.png', // Shatter Grenade
    1399219: 'ff53139f18628530891598936e7a8c13.png', // Coldsnap Grenade
    146194908: '4beec209d1009f30116a9a10721864aa.jpg', // Skip Grenade
    886607940: '72966b5c97e45d8668483f2263138613.jpg', // Magnetic Grenade - Prismatic
    934199459: '08b4d8632636f78c57425b844d7b42e4.png', // Glacier Grenade - Prismatic
    1013086087: '37a4f29aa2ef6ffcdee1a8eb6b5bfade.jpg', // Fusion Grenade
    1016030582: '12997544665705bbbd94742268ce7091.jpg', // Vortex Grenade
    1048847436: '12997544665705bbbd94742268ce7091.jpg', // Vortex Grenade - Prismatic
    1225978592: '5d65ba9eb04c2f3760eba0b5eec9be8a.jpg', // Grapple - Prismatic
    1255073825: '7dabddafe91884860ed108c440cc9591.jpg', // Void Spike
    1323461861: '11837de6306d28df467178af097d748b.jpg', // Pulse Grenade - Prismatic
    1377143502: 'f4e6254963db69408d94ae00f579a82e.jpg', // Slicewire Grenade
    1514173218: '562f1b6ca7ecda82248f4b02e833d211.jpg', // Scatter Grenade
    1517917190: 'a2c73298753fdd565a22d3d6712820ab.jpg', // Shackle Grenade - Prismatic
    1547656727: '72966b5c97e45d8668483f2263138613.jpg', // Magnetic Grenade
    1582574009: '04c36b4cfebda156a8eca2b257e3ce4f.jpg', // Arcbolt Grenade
    1713935764: '11837de6306d28df467178af097d748b.jpg', // Pulse Grenade
    1841016428: 'd7fa54aea967c101aeafcbc1163508d6.jpg', // Healing Grenade
    2202441959: 'bb77ba17b16192e7f383bc10a71bf014.jpg', // Firebolt Grenade
    2216698406: '720bf9cc73dce537c5ee5577e0edcf9b.jpg', // Solar Grenade
    2265076177: '17372092d1add4cf52bb4862037b418c.jpg', // Suppressor Grenade
    2400634603: 'e4aa73bf21f3da3e22f9e07475e2e614.jpg', // Thermite Grenade - Prismatic
    2470512752: '5d65ba9eb04c2f3760eba0b5eec9be8a.jpg', // Grapple
    2481624867: '9f4ace2bd6ab050148f54ff6f4ce9a0f.jpg', // Storm Grenade
    2581086849: '1dc2e8b05e9311431682e2bab28cf1ea.jpg', // Incendiary Grenade
    2809141585: 'a905c46ea9edc45f2773b30b719bd6dc.jpg', // Void Wall
    2809342386: 'a2c73298753fdd565a22d3d6712820ab.jpg', // Shackle Grenade
    2842514288: '0c322768dd41ac416e04dac131cf5fb5.jpg', // Swarm Grenade - Prismatic
    2909720723: '937015647a56bc422dd87fe784465548.jpg', // Flashbang Grenade
    2946990961: '05609c418be3a985a640632ccaca796b.jpg', // Tripmine Grenade
    2994412667: 'fd8f038f2d0a62c6a43024767998f383.jpg', // Lightning Grenade
    3040080535: 'd7fa54aea967c101aeafcbc1163508d6.jpg', // Healing Grenade - Prismatic
    3199702642: '0c322768dd41ac416e04dac131cf5fb5.jpg', // Swarm Grenade
    3232422679: '3ecbc1ab120d80d0aa322c0a18fa22a1.jpg', // Axion Bolt
    3897682694: '04c36b4cfebda156a8eca2b257e3ce4f.jpg', // Arcbolt Grenade - Prismatic
    3923577992: '17372092d1add4cf52bb4862037b418c.jpg', // Suppressor Grenade - Prismatic
    3969294337: 'e4aa73bf21f3da3e22f9e07475e2e614.jpg', // Thermite Grenade
    3994381207: '18a14aeac121b2a5c8699556b63e38fd.jpg', // Threadling Grenade - Prismatic
    4051767608: '5ed90305d6131582eb76abd99c487826.png', // Duskfield Grenade - Prismatic
    4198689901: '1d7e8eb7c2c5884cb658a1877a084548.jpg', // Flux Grenade
    4228170798: '18a14aeac121b2a5c8699556b63e38fd.jpg', // Threadling Grenade
    4241856103: '9f4ace2bd6ab050148f54ff6f4ce9a0f.jpg', // Storm Grenade - Prismatic
    4265391440: 'ff53139f18628530891598936e7a8c13.png', // Coldsnap Grenade - Prismatic
    // Grenade overrides
    599049453: 'e101d5271789720c8930459168603398.jpg', // Starfire Protocol
    790664813: '51d335e369d83d303203448c75fce439.png', // Bleak Watcher - Prismatic Aspect
    1262901521: '717e2702d16fb2175f81b54c2d62b7be.jpg', // Unbreakable - Prismatic Aspect
    1602994571: '717e2702d16fb2175f81b54c2d62b7be.jpg', // Unbreakable - Void Aspect
    1611241895: '8ea4e6ce75fcf446b699029aab9d6060.jpg', // Shinobu's Vow
    1656549672: '2e639c65526c331f1d97623d51ca3a09.jpg', // Touch of Thunder - Arc Aspect
    2321824285: '5a8a03d4876d34a89db6aedf6189ab86.jpg', // Chaos Accelerant - Void Aspect
    2555349547: '50c84155502586d5b852ce853131ee48.jpg', // Osmiomancy Gloves
    2642597904: '51d335e369d83d303203448c75fce439.png', // Bleak Watcher - Stasis Aspect
    2999866952: 'f1fd65d0fc4a21dcf29c4a18f347a62d.jpg', // Armamentarium
    3573490500: '87ed6eb97c923d6a8d0e14639f4b7791.png', // Spirit of the Armamentarium - Exotic Class Item Perk
    3982932616: '8c81d44ddde6e10ea83f65929c482dcb.jpg', // Nothing Manacles
    4249729127: '87de51bca878ac633a107e805426e95c.jpg', // Widow's Silk - Strand Aspect
    // Super abilities
    119041298: 'adb140aba83a6c14345852531d4ee2e0.png', // Thundercrash
    119041299: '5bc4f4029b38fd41d0232460b4295600.png', // Fists of Havoc
    375052468: '52f2eb1fefa20e9c7b064c190855d588.png', // Golden Gun: Marksman
    375052469: 'e19ebe4d56d6f95d582703f6b481813f.png', // Golden Gun: Deadshot
    375052471: '0b01a6ddceb7b0e2e86ebcb7a6a83eaa.png', // Blade Barrage
    1081893460: '31a0445d352fd44b62c9a8dd2752ccdf.png', // Stormtrance
    1081893461: 'b54195b2d82a31ae970ca85fb7fb0be7.png', // Chaos Reach
    1656118680: 'feb001db8e9776bc822007c74564c1b6.png', // Nova Warp
    1656118681: 'e9dc1cc0179cda4d2445845cf8992a7e.png', // Nova Bomb: Vortex
    1656118682: 'b1efa0eaa710653d85e2fcf5321047fb.png', // Nova Bomb: Cataclysm
    1869939001: '2e486aef07bd3551c35807f416ba0b6c.png', // Needlestorm - Prismatic
    1869939004: 'b1efa0eaa710653d85e2fcf5321047fb.png', // Nova Bomb: Cataclysm - Prismatic
    1869939005: 'ed2e5deb9b67c0120468ee136f98f2b2.png', // Song of Flame - Prismatic
    1869939006: 'c9f25c8f6d5e647366ffc4f71a825961.png', // Winter's Wrath - Prismatic
    1869939007: '31a0445d352fd44b62c9a8dd2752ccdf.png', // Stormtrance - Prismatic
    1885339915: '2e486aef07bd3551c35807f416ba0b6c.png', // Needlestorm
    2021620139: '3c522f849a7d4d86d5224d7d5d5671a4.png', // Glacial Quake
    2274196884: 'ed2e5deb9b67c0120468ee136f98f2b2.png', // Song of Flame
    2274196886: '89b89220e92c5b363d3e105c25a21640.png', // Daybreak
    2274196887: '2f3615ddcd86ab7c50653d2d1847c3bf.png', // Well of Radiance
    2370269384: '3da7e8684b09600e90ea5c16f1edebe0.png', // Silkstrike - Prismatic
    2370269388: '515dafc7f95e310e26bf3189f640231c.png', // Storm's Edge - Prismatic
    2370269389: '61feac4f1271ba6cecc29cc50e20ab5a.png', // Shadowshot: Deadfall - Prismatic
    2370269390: '52f2eb1fefa20e9c7b064c190855d588.png', // Golden Gun: Marksman - Prismatic
    2370269391: 'a8bbee32ce8f259e7b9e112c0c8a401a.png', // Silence and Squall - Prismatic
    2463983862: '3da7e8684b09600e90ea5c16f1edebe0.png', // Silkstrike
    2529942642: '228496331415f6854ef589f33c2a2622.png', // Bladefury - Prismatic
    2529942644: 'adb140aba83a6c14345852531d4ee2e0.png', // Thundercrash - Prismatic
    2529942645: '3c522f849a7d4d86d5224d7d5d5671a4.png', // Glacial Quake - Prismatic
    2529942646: 'ad8fd9cd668f4d980b29e26ade9e4369.png', // Twilight Arsenal - Prismatic
    2529942647: '9d1fd669f61cce4abd35dbefd22ba90c.png', // Hammer of Sol - Prismatic
    2625980631: 'a8bbee32ce8f259e7b9e112c0c8a401a.png', // Silence and Squall
    2722573681: '986e8f2dd0699371d605a331bb63742a.png', // Shadowshot: Moebius Quiver
    2722573682: '1fbfacd5dfe847c5cd0262c5616653ff.png', // Spectral Blades
    2722573683: '61feac4f1271ba6cecc29cc50e20ab5a.png', // Shadowshot: Deadfall
    2747500760: 'a0391bd2a8cf73c58cec261961db0136.png', // Burning Maul
    2747500761: '9d1fd669f61cce4abd35dbefd22ba90c.png', // Hammer of Sol
    3574662354: '228496331415f6854ef589f33c2a2622.png', // Bladefury
    3683904166: 'c9f25c8f6d5e647366ffc4f71a825961.png', // Winter's Wrath
    3769507632: 'edf23f2e6951efcab4c4b10630b6f7c4.png', // Gathering Storm
    3769507633: '435489f514e2bf88d25c452a96f2dff9.png', // Arc Staff
    3769507635: '515dafc7f95e310e26bf3189f640231c.png', // Storm's Edge
    4260353952: 'a929ea604d638e5e99125e48f76989e2.png', // Sentinel Shield
    4260353953: '1caf1eccf1072969ab93bd35fde62599.png', // Ward of Dawn
    4260353955: 'ad8fd9cd668f4d980b29e26ade9e4369.png', // Twilight Arsenal
    // Super overrides
    864224653: 'aed35bae5c7983884ca5a4809e78def2.jpg', // Pyrogale Gauntlets
    3960926756: 'a7c3ee955c5e8b1c20122206d1bf60ff.jpg', // Celestial Nighthawk
    // Class abilities
    25156514: '9b08ff451b1b63c88096bc32698c62a0.jpg', // Empowering Rift - Arc
    25156515: '21c913ded4a635f654ee47bed3d780be.jpg', // Healing Rift - Arc
    383852320: '5af22b96589e8e20148a711d46b90ff3.png', // Healing Rift - Strand
    383852321: '3208b3698319d9ef6c771c583ed0e36a.png', // Empowering Rift - Strand
    426473316: 'a0c91a37b3f1ad57da0e4e64ded13569.jpg', // Marksman's Dodge - Arc
    426473317: '7ad146429d1375f825841d33641650ac.jpg', // Gambler's Dodge - Arc
    489583096: '44389de78b61efe84346a87ed55a5f80.jpg', // Towering Barricade - Arc
    489583097: '095be27fd5f742a241fe77176e80cfdf.jpg', // Rally Barricade - Arc
    489583098: '24fec20486dcadb8be276226b56c5500.jpg', // Thruster
    1282157890: '5bb832a0d1719210c76442528d9ca1ac.png', // Gambler's Dodge - Strand
    1282157891: '6148e0135ab295e24888a4b083e4e480.png', // Marksman's Dodge - Strand
    1444664836: '344563b4a5bee94734c4499ef83a6ac2.jpg', // Phoenix Dive - Prismatic
    1444664838: 'd2b480f1161f83a84476f0e097c78096.png', // Healing Rift - Prismatic
    1444664839: 'bd415a1fb6bd0f2323f4b8b2c72ba8a1.png', // Empowering Rift - Prismatic
    2087010644: 'd29754d40cae05f736b8318b1654dc9a.png', // Rally Barricade - Strand
    2087010645: '04e9c35e9f14147ce3898cea505dc7cf.png', // Towering Barricade - Strand
    2209081648: '7ed7831666e47cd300a5b1529584c18c.jpg', // Empowering Rift - Void
    2209081649: '12e2bcbfb817e4f67ec6eeda111c0790.jpg', // Healing Rift - Void
    2495523340: 'b727baee6fe4228fbe35743a3bb199a9.jpg', // Towering Barricade - Solar
    2495523341: '278392023803641890167602fef8bb4f.jpg', // Rally Barricade - Solar
    2711519340: 'f4190b3803b5ab33c08838dc8e22bf60.png', // Gambler's Dodge - Prismatic
    2711519341: 'a340122b47c35efc613d89438e9ec7e4.png', // Marksman's Dodge - Prismatic
    2711519343: '7b7917cbb4697af66a810def2b558328.jpg', // Acrobat's Dodge - Prismatic
    2722641740: '8042b480c9dea2fc3301e15e7695feaf.jpg', // Towering Barricade - Void
    2722641741: 'dbf616cee47329f90049fa84655790b8.jpg', // Rally Barricade - Void
    2816982784: '17c8532ba08411f2cad7fe8a443a63d0.jpg', // Marksman's Dodge - Void
    2816982785: '06f00a7fbe80686a21c95d53e1506ed1.jpg', // Gambler's Dodge - Void
    2868073560: 'dfe44718169a017a86b8d8cab0d4e18a.png', // Rally Barricade - Prismatic
    2868073561: '1486c22fb9b3b73e6318812f10349c1a.png', // Towering Barricade - Prismatic
    2868073563: '24fec20486dcadb8be276226b56c5500.jpg', // Thruster - Prismatic
    2979486801: '344563b4a5bee94734c4499ef83a6ac2.jpg', // Phoenix Dive
    2979486802: '88925f27c4a89905a3bde07f9602763c.jpg', // Empowering Rift - Solar
    2979486803: '1cf5b4574886d65d39e4016d798c96a6.jpg', // Healing Rift - Solar
    3260056808: '04e9c35e9f14147ce3898cea505dc7cf.png', // Towering Barricade - Stasis
    3260056809: 'd29754d40cae05f736b8318b1654dc9a.png', // Rally Barricade - Stasis
    3492047640: '3208b3698319d9ef6c771c583ed0e36a.png', // Empowering Rift - Stasis
    3492047641: '5af22b96589e8e20148a711d46b90ff3.png', // Healing Rift - Stasis
    3636300852: '7b7917cbb4697af66a810def2b558328.jpg', // Acrobat's Dodge
    3636300854: 'a87b7b80d34f93fecf446486e9e683e7.jpg', // Marksman's Dodge - Solar
    3636300855: 'a701bc92b729da5331aee944106912cf.jpg', // Gambler's Dodge - Solar
    3933525366: '6148e0135ab295e24888a4b083e4e480.png', // Marksman's Dodge - Stasis
    3933525367: '5bb832a0d1719210c76442528d9ca1ac.png', // Gambler's Dodge - Stasis
    // Class overrides
    508515818: 'd2fdd193c4536cbc9cdaa82e24b7125a.jpg', // Mask of Bakris
    523456396: '387f53c382d5e3ef7156e2149f79a57b.jpg', // Arbor Warden
    925466717: 'f2099f4fcd39c3ed4f87ec55e05a68ea.jpg', // Eye of Another World
    1168370782: 'fe62cafbd9124a2ee12d35dbe6fdde3a.jpg', // The Sixth Coyote
    1262901525: '921a526761ce27c1f419d0bc1aafbf5f.jpg', // Drengr's Lash - Prismatic Aspect
    1602994569: '5428b311ff07d2bacb073e551ed2bea1.jpg', // Bastion - Void Aspect
    1734674241: '8c6e9159014b670c7e316aee4b1df3a8.jpg', // Icefall Mantle
    2835214897: 'f0311771bc0f771779301102d62c0ae0.jpg', // Threaded Specter - Prismatic
    3066103997: 'c1f8cb8d59fc2d885b607e68020465b6.jpg', // Crackshot - Solar Aspect
    3573490508: 'f093d552bec2248e94fed1a960d62dde.png', // Spirit of Hoarfrost - Exotic Class Item Perk
    3751917990: 'aa2934eb8a1990f6a1e76402ba12f26a.png', // Spirit of the Coyote - Exotic Class Item Perk
    4165710258: 'e1c35c4941cc7848e2b5de7bacd17232.jpg', // Hoarfrost-Z
    4249729125: 'f0311771bc0f771779301102d62c0ae0.jpg', // Threaded Specter
    // Movement sources
    53126580: '98491ae0d08dc78211ff10f34e42c923.jpg', // Peacekeepers
    1133590731: '9dda4b4c36d637e806773bf9d124e37d.png', // Enhanced Athletics
    1331482397: 'eb279fe06dcd9199fccda5120e244a63.jpg', // MIDA Multi-Tool
    1437375562: '926af59fac979ff38b102813ed1e661f.jpg', // Dunemarchers
    1458010786: '6db8cd21c2b3e6fffeb6f111d6c70dd2.png', // Lightweight Frame
    1709794165: '2fedf8f208ae4c7f41ef37597d4a671b.jpg', // Radiant Dance Machines
    1888623310: 'c72e5f5231907cd3382d13b6197ba7bd.png', // MIDA Synergy (Macro-Tool)
    2213377102: 'd8d316f540b241ebab16b4c9a6e73d18.png', // MIDA Synergy
    2272984656: '029faa3dc0d82eefef581dec7820d643.jpg', // Echo of Dilation
    2405271937: '24e61da37158d8c105650edb74ae2bac.jpg', // St0mp-EE5
    2405271939: 'fa501bf3740c6b0cdc91f2cafd0547a3.jpg', // Lucky Pants
    3091068917: '6c68d32bd7dd8a61b059c44ac1218272.png', // Sublime Transit (Per Audacia 4-Piece) (set perk)
    3337759189: '5c188812dc0dca96e015d2876e900637.jpg', // Transversive Steps
    // Weapons
    347366834: 'cdfbfd3f098329a367294f191070f8c4.jpg', // Ace of Spades
    882778888: '6e4408c36fd0fc44222ba42f8e73775b.jpg', // Rose
    2699423382: '80ca57a92f19cc46f2ea4d1677e4738b.jpg', // MIDA Macro-Tool
    3026836571: 'c2dc5dee3368836a8a0f30a301ca490f.jpg', // Multimach CCX
    3946054154: '598bcad45fc6aae3fd394ec43a586c9c.jpg', // MIDA Mini-Tool
    1363886209: 'b62083eed6a4708e581fc9a061bcc8e9.jpg', // Gjallarhorn
    2069224589: '51c53df606cca474dce3cadbf7d5ce28.jpg', // One Thousand Voices
    3325463374: '4a08027f7b5752f84d183ecc61682c3e.jpg', // Thunderlord
    4036115577: 'af232d6f94c12a4cf1080e659264294f.jpg', // Sleeper Simulant
};

/** The class glyphs, by class name. They are masks, so they take the color of the text. */
export const guardianIcons = { Hunter: hunterIcon, Titan: titanIcon, Warlock: warlockIcon };

// An override keyed by a class hash (Warlock grenades) has no item icon: it shows its class.
const classIcons = new Map(
    movement.Classes.map(({ ClassHash, Name }) => [
        ClassHash,
        guardianIcons[Name as keyof typeof guardianIcons],
    ]),
);

/** The icon for a Manifest hash, or nothing when this page has none for it. */
export function iconFor(hash: number): Icon | undefined {
    const glyph = classIcons.get(hash);
    if (glyph) return { src: glyph, mask: true };
    const file = iconFiles[hash];
    return file ? { src: CDN + file } : undefined;
}
