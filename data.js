// Verse counts (Hafs), names, South Asian (Indo-Pak) para starts, and reciters on everyayah.com (folder, name, full size in MB).
const COUNTS=[7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
const NAMES="Al-Fatiha,Al-Baqarah,Aal-e-Imran,An-Nisa,Al-Maidah,Al-Anam,Al-Araf,Al-Anfal,At-Taubah,Yunus,Hud,Yusuf,Ar-Raad,Ibrahim,Al-Hijr,An-Nahl,Bani Israil,Al-Kahf,Maryam,Taha,Al-Anbiya,Al-Hajj,Al-Muminun,An-Noor,Al-Furqan,Ash-Shuara,An-Naml,Al-Qasas,Al-Ankabut,Ar-Rum,Luqman,As-Sajdah,Al-Ahzab,Saba,Fatir,Yaseen,As-Saffat,Suad,Az-Zumar,Al-Mumin,Ha Meem Sajdah,Ash-Shura,Az-Zukhruf,Ad-Dukhan,Al-Jasiyah,Al-Ahqaf,Muhammad,Al-Fath,Al-Hujurat,Qaaf,Az-Zariyat,At-Tur,An-Najm,Al-Qamar,Ar-Rahman,Al-Waqiah,Al-Hadid,Al-Mujadilah,Al-Hashr,Al-Mumtahinah,As-Saff,Al-Jumuah,Al-Munafiqun,At-Taghabun,At-Talaq,At-Tahrim,Al-Mulk,Al-Qalam,Al-Haqqah,Al-Maarij,Nooh,Al-Jinn,Al-Muzzammil,Al-Muddassir,Al-Qiyamah,Ad-Dahr,Al-Mursalat,An-Naba,An-Naziat,Abasa,At-Takwir,Al-Infitar,Al-Mutaffifin,Al-Inshiqaq,Al-Buruj,At-Tariq,Al-Ala,Al-Ghashiyah,Al-Fajr,Al-Balad,Ash-Shams,Al-Lail,Ad-Duha,Al-Inshirah,At-Teen,Al-Alaq,Al-Qadr,Al-Bayyinah,Az-Zilzal,Al-Adiyat,Al-Qariah,At-Takasur,Al-Asr,Al-Humazah,Al-Feel,Quraish,Al-Maun,Al-Kausar,Al-Kafirun,An-Nasr,Al-Lahab,Al-Ikhlas,Al-Falaq,An-Nas".split(",");
// Other names people use (Roman and Urdu/Arabic).
const ALIASES={3:["Ale Imran","ال عمران"],9:["Baraat","براءة"],17:["Isra","الاسراء","بنی اسرائیل"],36:["Yasin","یسین","یاسین"],38:["Saad","Sad","صاد"],40:["Ghafir","Momin","المومن"],41:["Fussilat","فصلت","حم السجدہ"],45:["Jathiyah"],50:["Qaf","قاف"],51:["Dhariyat"],74:["Muddaththir"],76:["Insan","الدہر"],94:["Sharh","Alam Nashrah","الم نشرح","الانشراح"],96:["Iqra","اقرا"],99:["Zalzalah","الزلزال"],102:["Takathur"],108:["Kauthar","Kawthar"],111:["Masad","Tabbat","اللهب","تبت"],112:["Qul Huwallah"],20:["Ta Ha","طہ"],31:["Lukman"]};
const PARA_START=[[1,1],[2,142],[2,253],[3,92],[4,24],[4,148],[5,83],[6,111],[7,88],[8,41],[9,94],[11,6],[12,53],[15,2],[17,1],[18,75],[21,1],[23,1],[25,21],[27,60],[29,45],[33,31],[36,22],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]];
const PARA_NAMES="Alif Laam Meem,Sayaqool,Tilkar Rusul,Lan Tana Lu,Wal Mohsanat,La Yuhibbullah,Wa Iza Samiu,Wa Lau Annana,Qalal Malau,Wa Alamu,Yatazeroon,Wa Mamin Dabbah,Wa Ma Ubarriu,Rubama,Subhanallazi,Qal Alam,Iqtaraba,Qad Aflaha,Wa Qalallazina,Amman Khalaqa,Utlu Ma Oohiya,Wa Manyaqnut,Wa Mali,Faman Azlam,Ilaihi Yuraddu,Ha Meem,Qala Fama Khatbukum,Qad Sami Allah,Tabarakallazi,Amma Yatasaaloon".split(",");
const QARIS=[
["Abdurrahmaan_As-Sudais_64kbps","Abdur Rahman As-Sudais",583],
["Saood_ash-Shuraym_64kbps","Saud Ash-Shuraim",509],
["baleela","Bandar Baleela",1582],
["Abdullaah_3awwaad_Al-Juhaynee_128kbps","Abdullah Awad Al-Juhani",1129],
["Alafasy_64kbps","Mishary Rashid Alafasy",824],
["Abdul_Basit_Murattal_64kbps","Abdul Basit Abdus Samad",863],
["Husary_64kbps","Mahmoud Khalil Al-Husary",1173],
["Minshawy_Murattal_128kbps","Siddiq Al-Minshawi",1590],
["Maher_AlMuaiqly_64kbps","Maher Al-Muaiqly",585],
["Ghamadi_40kbps","Saad Al-Ghamdi",425],
["Yasser_Ad-Dussary_128kbps","Yasser Ad-Dosari",1433],
["Nasser_Alqatami_128kbps","Nasser Al-Qatami",1126],
["Abu_Bakr_Ash-Shaatree_64kbps","Abu Bakr Ash-Shatri",729],
["ahmed_ibn_ali_al_ajamy_128kbps","Ahmed Al-Ajmi",1436],
["Hudhaify_64kbps","Ali Al-Hudhaify",816],
["Muhammad_Ayyoub_64kbps","Muhammad Ayyub",890],
["Hani_Rifai_64kbps","Hani Ar-Rifai",701]];
