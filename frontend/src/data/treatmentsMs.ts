/**
 * Bahasa Melayu care tips: the same records as the backend's treatments.json (same keys, same number of steps),
 * shown when the app language is Bahasa Melayu. Disease and product names stay as in the English source.
 */
export type TreatmentText = { description: string; quick_fixes: string[]; prevention: string[] };

export const treatmentsMs: Record<string, TreatmentText> = {
  "Chilli___Anthracnose": {
    "description": "Penyakit kulat oleh spesies Colletotrichum yang menghasilkan lekuk gelap pada buah, selalunya dengan jisim spora merah jambu hingga jingga, serta bintik gelap pada daun dan batang.",
    "quick_fixes": [
      "Buang dan musnahkan buah, daun dan batang yang dijangkiti.",
      "Elakkan siraman dari atas dan petik buah sebaik masak.",
      "Sembur fungisid berlabel mengikut jadual produk."
    ],
    "prevention": [
      "Guna benih dan anak pokok yang diperakui bebas penyakit.",
      "Jangan tanam cili, lada dan tomato di tempat yang sama sekurang-kurangnya dua tahun.",
      "Pastikan kanopi terbuka dan elakkan bekerja di antara pokok yang basah."
    ]
  },
  "Chilli___Damping_Off": {
    "description": "Penyakit bawaan tanah oleh kulat seperti Pythium dan Rhizoctonia yang mereputkan benih dan merebahkan anak benih di paras tanah.",
    "quick_fixes": [
      "Buang anak benih yang rebah bersama tanah di sekelilingnya.",
      "Baiki saliran dan kurangkan siraman batas semaian.",
      "Sembur fungisid rebah anak benih berlabel jika kerosakan berterusan."
    ],
    "prevention": [
      "Guna media semaian bersih dan bekas yang disterilkan.",
      "Semai jarang-jarang dan pastikan batas semaian hangat dan berudara.",
      "Elakkan siraman berlebihan dan anak benih yang terlalu rapat."
    ]
  },
  "Chilli___Leaf_Curl_Virus": {
    "description": "Begomovirus yang dibawa lalat putih; daun keriting ke atas, berkedut dan menguning, dan pokok terbantut. Tiada penawar.",
    "quick_fixes": [
      "Buang dan musnahkan pokok yang dijangkiti untuk kurangkan penularan virus.",
      "Kawal lalat putih dengan perangkap, semburan sabun atau produk yang diluluskan.",
      "Jangan simpan benih daripada pokok yang dijangkiti."
    ],
    "prevention": [
      "Tanam varieti cili yang rintang jika ada.",
      "Guna perangkap melekit kuning dan pasang jaring pada bukaan tapak semaian atau rumah hijau.",
      "Kawal rumpai yang boleh menjadi tempat lalat putih di sekitar tanaman."
    ]
  },
  "Chilli___Leaf_Spot": {
    "description": "Penyakit kulat oleh spesies Cercospora yang menghasilkan bintik perang bulat dengan bahagian tengah kelabu pucat pada daun cili dan boleh menyebabkan daun gugur awal.",
    "quick_fixes": [
      "Buang dan musnahkan daun yang banyak bintik.",
      "Baiki aliran udara dengan menjarakkan dan mencantas pokok.",
      "Sembur fungisid berlabel jika bintik terus merebak."
    ],
    "prevention": [
      "Jangan tanam cili dan tanaman keluarga terung di tempat yang sama berturut-turut.",
      "Siram di pangkal pokok dan elakkan siraman dari atas.",
      "Buang sisa tanaman pada akhir musim."
    ]
  },
  "Chilli___Veinal_Mottle_Virus": {
    "description": "Potyvirus yang dibawa afid; belang hijau cerah dan gelap di sepanjang urat daun, daun herot dan kurang buah. Tiada penawar.",
    "quick_fixes": [
      "Buang dan musnahkan pokok yang dijangkiti; jangan jadikan kompos.",
      "Kawal afid dengan produk yang diluluskan dan pantau pucuk baharu.",
      "Bersihkan alatan dan tangan antara pokok."
    ],
    "prevention": [
      "Guna benih bebas virus yang diperakui dan varieti rintang jika ada.",
      "Kawal rumpai yang boleh menjadi tempat afid di sekitar tanaman.",
      "Periksa pucuk baharu dengan kerap untuk belang dan afid."
    ]
  },
  "Chilli___Whitefly": {
    "description": "Serangga penghisap getah yang berkumpul di bawah daun, menyebabkan daun menguning dan pokok terbantut, serta mengeluarkan embun madu yang membawa kulapuk jelaga. Ia juga menyebarkan virus.",
    "quick_fixes": [
      "Sembur bahagian bawah daun dengan sabun racun serangga atau produk berlabel.",
      "Buang daun yang teruk diserang dan lupuskan.",
      "Gantung perangkap melekit kuning untuk memantau dan mengurangkan serangga dewasa."
    ],
    "prevention": [
      "Periksa bahagian bawah daun dengan kerap, terutama ketika cuaca panas.",
      "Galakkan pemangsa semula jadi seperti kumbang kura-kura dan tebuan parasit.",
      "Pasang jaring pada bukaan tapak semaian dan rumah hijau."
    ]
  },
  "Chilli___Yellowish": {
    "description": "Daun cili menguning secara umum (klorosis), selalunya akibat kekurangan nutrien, tekanan air atau jangkitan virus awal, bukan satu patogen sahaja.",
    "quick_fixes": [
      "Periksa kelembapan tanah dan betulkan siraman yang berlebihan atau kurang.",
      "Baja dengan baja seimbang yang mengandungi mikronutrien.",
      "Buang daun yang sangat kuning dan periksa jika ada perosak."
    ],
    "prevention": [
      "Kekalkan pH dan kesuburan tanah dalam julat yang disyorkan.",
      "Siram secara konsisten dan letak sungkupan untuk menstabilkan kelembapan tanah.",
      "Pantau pucuk baharu jika kekuningan merebak ke seluruh pokok."
    ]
  },
  "Chilli___healthy": {
    "description": "Daun tidak menunjukkan tanda penyakit atau kerosakan perosak.",
    "quick_fixes": [
      "Teruskan jadual siraman dan pembajaan sekarang.",
      "Periksa bahagian bawah daun untuk tanda awal perosak."
    ],
    "prevention": [
      "Siram di pangkal pokok supaya daun kekal kering.",
      "Tukar batas setiap musim dan letak sungkupan untuk kurangkan percikan."
    ]
  },
  "Pepper,_bell___Bacterial_spot": {
    "description": "Penyakit bakteria oleh spesies Xanthomonas yang menghasilkan bintik lembap yang bertukar perang dengan lingkaran kuning pada daun dan buah.",
    "quick_fixes": [
      "Buang dan musnahkan daun dan buah yang dijangkiti.",
      "Sembur bakterisid berasaskan kuprum berlabel seperti yang diarahkan.",
      "Hentikan siraman dari atas dan siram di pangkal sahaja."
    ],
    "prevention": [
      "Jangan tanam lada, tomato dan tanaman keluarga terung di tempat yang sama selama dua hingga tiga tahun.",
      "Guna benih dan anak pokok yang diperakui bebas penyakit.",
      "Elakkan memegang pokok ketika daun basah."
    ]
  },
  "Pepper,_bell___healthy": {
    "description": "Daun tidak menunjukkan tanda penyakit atau kerosakan perosak.",
    "quick_fixes": [
      "Teruskan jadual siraman dan pembajaan sekarang.",
      "Periksa bahagian bawah daun untuk tanda awal perosak."
    ],
    "prevention": [
      "Siram di pangkal pokok supaya daun kekal kering.",
      "Tukar batas setiap musim dan letak sungkupan untuk kurangkan percikan."
    ]
  },
  "Potato___Early_blight": {
    "description": "Penyakit kulat oleh Alternaria solani yang menghasilkan bintik perang gelap seperti sasaran pada daun tua dan boleh mengurangkan hasil.",
    "quick_fixes": [
      "Buang dan musnahkan daun bawah yang teruk dijangkiti.",
      "Sembur fungisid berlabel sebaik tanda pertama muncul.",
      "Pastikan pokok cukup air dan baja untuk kurangkan tekanan."
    ],
    "prevention": [
      "Jangan tanam kentang dan tomato di tempat yang sama sekurang-kurangnya dua tahun.",
      "Letak sungkupan supaya tanah tidak terpercik ke daun bawah.",
      "Tanam ubi benih kentang yang diperakui bebas penyakit."
    ]
  },
  "Potato___Late_blight": {
    "description": "Penyakit yang merebak pantas oleh Phytophthora infestans; lesi besar lembap, kulapuk putih di bawah daun dan pokok cepat layu.",
    "quick_fixes": [
      "Buang dan musnahkan pokok yang dijangkiti dengan segera; jangan jadikan kompos.",
      "Sembur fungisid pelindung pada pokok sihat yang tinggal.",
      "Tuai dan simpan ubi daripada pokok yang tidak dijangkiti sahaja."
    ],
    "prevention": [
      "Tanam ubi benih kentang yang diperakui bebas penyakit.",
      "Elakkan siraman dari atas dan daun basah terlalu lama.",
      "Pantau ramalan cuaca dan rawat lebih awal ketika risiko tinggi."
    ]
  },
  "Potato___healthy": {
    "description": "Daun tidak menunjukkan tanda penyakit atau kerosakan perosak.",
    "quick_fixes": [
      "Teruskan jadual siraman dan menimbus batas sekarang.",
      "Periksa pokok berdekatan untuk tanda awal hawar."
    ],
    "prevention": [
      "Giliran tanaman dan guna ubi benih yang diperakui.",
      "Siram di pangkal pokok dan elakkan siraman waktu petang."
    ]
  },
  "Rice___Bacterial_Leaf_Blight": {
    "description": "Penyakit bakteria oleh Xanthomonas oryzae pv. oryzae yang menghasilkan jalur lembap yang bertukar kuning hingga putih dan boleh melayukan anak padi.",
    "quick_fixes": [
      "Keringkan petak sawah dan elakkan siraman dari atas jika boleh.",
      "Buang dan musnahkan pokok yang teruk dijangkiti.",
      "Guna bakterisid berlabel hanya jika dibenarkan dan disyorkan."
    ],
    "prevention": [
      "Tanam varieti padi yang rintang jika ada.",
      "Guna benih yang diperakui bebas penyakit dan elakkan nitrogen berlebihan.",
      "Giliran tanaman dan urus sisa jerami antara musim."
    ]
  },
  "Rice___Brown_Spot": {
    "description": "Penyakit kulat oleh Bipolaris oryzae yang menghasilkan bintik perang bujur dengan bahagian tengah kelabu pada daun dan boleh merosakkan warna bijirin.",
    "quick_fixes": [
      "Sembur fungisid berlabel jika bintik merebak pada pokok muda.",
      "Buang atau benamkan sisa tanaman yang dijangkiti selepas tuaian.",
      "Kekalkan nutrisi seimbang untuk kurangkan tekanan pokok."
    ],
    "prevention": [
      "Guna benih yang diperakui bebas penyakit dan dirawat terhadap kulat bawaan benih.",
      "Jangan tanam padi di tempat yang sama sekurang-kurangnya satu musim.",
      "Seimbangkan nitrogen dan air untuk elakkan tekanan pokok."
    ]
  },
  "Rice___Leaf_Blast": {
    "description": "Penyakit kulat oleh Magnaporthe oryzae yang menghasilkan lesi berbentuk berlian atau gelendong dengan bahagian tengah kelabu dan tepi perang pada daun.",
    "quick_fixes": [
      "Sembur fungisid karah berlabel sebaik lesi mula kelihatan.",
      "Elakkan nitrogen berlebihan yang menghasilkan pertumbuhan lembut dan mudah dijangkiti.",
      "Buang atau benamkan sisa yang dijangkiti selepas tuaian."
    ],
    "prevention": [
      "Tanam varieti padi yang rintang karah jika ada.",
      "Giliran tanaman dan urus sisa jerami antara musim.",
      "Pastikan air sawah sekata dan elakkan daun basah terlalu lama."
    ]
  },
  "Rice___Leaf_scald": {
    "description": "Penyakit kulat oleh Microdochium oryzae yang menghasilkan lesi perang berzon bermula di hujung daun dan merebak ke bawah.",
    "quick_fixes": [
      "Buang dan musnahkan daun yang teruk dijangkiti jika boleh.",
      "Sembur fungisid berlabel jika tanda merebak.",
      "Kurangkan tekanan pokok dengan air dan nutrisi yang seimbang."
    ],
    "prevention": [
      "Guna benih yang diperakui bebas penyakit dan varieti rintang jika ada.",
      "Elakkan nitrogen berlebihan dan tanaman terlalu rapat.",
      "Buang sisa tanaman dan jangan tanam padi berturut-turut di tempat yang sama."
    ]
  },
  "Rice___Sheath_Blight": {
    "description": "Penyakit kulat oleh Rhizoctonia solani yang menghasilkan lesi bujur hijau kelabu pada pelepah daun, boleh merebak ke daun dan menyebabkan pokok rebah.",
    "quick_fixes": [
      "Sembur fungisid berlabel apabila lesi muncul pada pelepah atas.",
      "Keringkan petak sawah seketika untuk kurangkan kelembapan di pangkal pokok.",
      "Buang atau benamkan sisa yang dijangkiti selepas tuaian."
    ],
    "prevention": [
      "Elakkan tanaman terlalu rapat dan nitrogen berlebihan.",
      "Jangan tanam padi berturut-turut dan urus sisa jerami antara musim.",
      "Guna varieti rintang jika ada dan pastikan air sawah sekata."
    ]
  },
  "Rice___healthy": {
    "description": "Daun tidak menunjukkan tanda penyakit atau kerosakan perosak.",
    "quick_fixes": [
      "Teruskan jadual pengairan dan pembajaan sekarang.",
      "Periksa kawasan berdekatan untuk tanda awal penyakit."
    ],
    "prevention": [
      "Giliran tanaman dan urus sisa setiap musim.",
      "Seimbangkan nitrogen dan air untuk elakkan tekanan pokok."
    ]
  },
  "Tomato___Bacterial_spot": {
    "description": "Penyakit bakteria oleh spesies Xanthomonas yang menghasilkan bintik kecil lembap yang bertukar perang gelap dengan lingkaran kuning pada daun dan buah.",
    "quick_fixes": [
      "Buang dan musnahkan daun dan buah yang dijangkiti.",
      "Sembur produk berasaskan kuprum berlabel mengikut label.",
      "Hentikan siraman dari atas dan elakkan bekerja di antara pokok yang basah."
    ],
    "prevention": [
      "Guna benih dan anak pokok yang diperakui bebas penyakit.",
      "Jangan tanam tomato dan lada di tempat yang sama selama dua hingga tiga tahun.",
      "Bersihkan alatan dan tangan antara pokok."
    ]
  },
  "Tomato___Early_blight": {
    "description": "Penyakit kulat oleh Alternaria solani yang menghasilkan bintik perang gelap bergelang seperti sasaran, biasanya bermula pada daun bawah yang tua.",
    "quick_fixes": [
      "Buang daun yang teruk dijangkiti dengan alatan yang bersih.",
      "Elakkan membasahkan daun ketika menyiram.",
      "Baiki peredaran udara di sekeliling pokok."
    ],
    "prevention": [
      "Pastikan kawasan tanaman bersih.",
      "Elakkan siraman dari atas jika boleh.",
      "Pantau daun baharu untuk tanda tambahan."
    ]
  },
  "Tomato___Late_blight": {
    "description": "Penyakit yang merebak pantas oleh Phytophthora infestans; lesi besar berminyak hijau kelabu dengan kulapuk putih di bawah daun.",
    "quick_fixes": [
      "Buang dan musnahkan pokok yang dijangkiti dengan segera; jangan jadikan kompos.",
      "Sembur fungisid pelindung pada pokok sihat yang tinggal.",
      "Pastikan daun kering dan baiki pengudaraan di sekeliling pokok."
    ],
    "prevention": [
      "Elakkan siraman dari atas dan siraman waktu petang.",
      "Tanam anak pokok yang diperakui bebas penyakit.",
      "Pantau cuaca dan rawat lebih awal ketika cuaca sejuk dan basah."
    ]
  },
  "Tomato___Leaf_Mold": {
    "description": "Penyakit kulat yang suka kelembapan tinggi; tompok hijau pucat hingga kuning di atas daun dan kulapuk hijau zaitun di bawahnya.",
    "quick_fixes": [
      "Buang daun yang dijangkiti dan tambah pengudaraan.",
      "Kurangkan kelembapan dengan aliran udara dan jarak tanaman yang lebih baik.",
      "Sembur fungisid berlabel jika cuaca kekal lembap."
    ],
    "prevention": [
      "Kekalkan kelembapan rumah hijau di bawah kira-kira 85 peratus.",
      "Siram di pangkal pokok dan elakkan membasahkan daun.",
      "Cantas daun bawah untuk melancarkan aliran udara."
    ]
  },
  "Tomato___Septoria_leaf_spot": {
    "description": "Penyakit kulat oleh Septoria lycopersici yang menghasilkan bintik bulat kecil dengan bahagian tengah kelabu dan tepi gelap pada daun bawah.",
    "quick_fixes": [
      "Buang dan musnahkan daun bawah yang dijangkiti.",
      "Letak sungkupan di permukaan tanah untuk elakkan percikan.",
      "Sembur fungisid berlabel jika bintik terus merebak."
    ],
    "prevention": [
      "Pacak dan cantas pokok untuk aliran udara yang lebih baik.",
      "Jangan tanam tomato di tempat yang sama sekurang-kurangnya dua tahun.",
      "Elakkan siraman dari atas dan buang sisa tanaman."
    ]
  },
  "Tomato___Spider_mites Two-spotted_spider_mite": {
    "description": "Hama penusuk-penghisap yang menyebabkan bintik pucat halus pada daun, sarang halus dan daun bertukar gangsa; ia membiak dalam cuaca panas dan kering.",
    "quick_fixes": [
      "Sembur bahagian bawah daun dengan air untuk memecahkan koloni hama.",
      "Sembur sabun racun serangga atau mitisid berlabel seperti yang diarahkan.",
      "Buang daun yang teruk diserang dan lupuskan."
    ],
    "prevention": [
      "Elakkan tekanan kemarau dengan siraman yang konsisten.",
      "Galakkan pemangsa semula jadi seperti hama pemangsa.",
      "Periksa bahagian bawah daun dengan kerap ketika cuaca panas dan kering."
    ]
  },
  "Tomato___Target_Spot": {
    "description": "Penyakit kulat oleh Corynespora cassiicola yang menghasilkan lesi perang bergelang pada daun, batang dan buah.",
    "quick_fixes": [
      "Buang daun dan buah yang dijangkiti dari pokok dan tanah.",
      "Baiki aliran udara dengan mencantas dan menjarakkan pokok.",
      "Sembur fungisid berlabel jika lesi merebak."
    ],
    "prevention": [
      "Jangan tanam tomato dan perumah lain di tempat yang sama berturut-turut.",
      "Elakkan siraman dari atas dan daun basah terlalu lama.",
      "Buang sisa tanaman pada akhir musim."
    ]
  },
  "Tomato___Tomato_Yellow_Leaf_Curl_Virus": {
    "description": "Virus yang dibawa lalat putih; daun keriting ke atas, menguning dan terbantut, dan buah sangat berkurangan. Tiada penawar.",
    "quick_fixes": [
      "Buang dan musnahkan pokok yang dijangkiti untuk kurangkan penularan virus.",
      "Kawal lalat putih dengan perangkap, semburan sabun atau produk yang diluluskan.",
      "Jangan simpan benih daripada pokok yang dijangkiti."
    ],
    "prevention": [
      "Tanam varieti tomato yang rintang jika ada.",
      "Guna perangkap melekit kuning dan pasang jaring pada bukaan rumah hijau.",
      "Kawal rumpai yang boleh menjadi tempat lalat putih di sekitar tanaman."
    ]
  },
  "Tomato___Tomato_mosaic_virus": {
    "description": "Virus yang sangat stabil, merebak melalui sentuhan dan alatan tercemar; daun berbelang hijau cerah dan gelap, herot dan terbantut. Tiada penawar.",
    "quick_fixes": [
      "Buang dan musnahkan pokok yang dijangkiti; jangan jadikan kompos.",
      "Bersihkan alatan dan tangan dengan teliti antara pokok.",
      "Elakkan memegang pokok selepas menggunakan produk tembakau."
    ],
    "prevention": [
      "Guna varieti rintang dan benih bebas virus yang diperakui.",
      "Bersihkan alatan mencantas dengan produk yang sesuai antara pokok.",
      "Basuh tangan sebelum bekerja dengan tanaman dan kawal rumpai."
    ]
  },
  "Tomato___healthy": {
    "description": "Model mengenal pasti daun ini sebagai sihat.",
    "quick_fixes": [
      "Teruskan siraman yang sesuai.",
      "Berikan cahaya matahari dan keadaan tumbesaran yang sesuai."
    ],
    "prevention": [
      "Periksa daun dengan kerap.",
      "Pantau pokok jika ada perubahan warna atau tumbesaran."
    ]
  }
};
