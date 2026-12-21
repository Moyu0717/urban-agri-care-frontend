import type { ImageSourcePropType } from 'react-native';

/** One example photo per class, from the training dataset (resized to 320 px), for the Disease Guide. */
export const guideImages: Record<string, ImageSourcePropType> = {
  'Chilli___Anthracnose': require('../../assets/guide/chilli-anthracnose.jpg'),
  'Chilli___Damping_Off': require('../../assets/guide/chilli-damping_off.jpg'),
  'Chilli___Leaf_Curl_Virus': require('../../assets/guide/chilli-leaf_curl_virus.jpg'),
  'Chilli___Leaf_Spot': require('../../assets/guide/chilli-leaf_spot.jpg'),
  'Chilli___Veinal_Mottle_Virus': require('../../assets/guide/chilli-veinal_mottle_virus.jpg'),
  'Chilli___Whitefly': require('../../assets/guide/chilli-whitefly.jpg'),
  'Chilli___Yellowish': require('../../assets/guide/chilli-yellowish.jpg'),
  'Chilli___healthy': require('../../assets/guide/chilli-healthy.jpg'),
  'Pepper,_bell___Bacterial_spot': require('../../assets/guide/pepper_bell-bacterial_spot.jpg'),
  'Pepper,_bell___healthy': require('../../assets/guide/pepper_bell-healthy.jpg'),
  'Potato___Early_blight': require('../../assets/guide/potato-early_blight.jpg'),
  'Potato___Late_blight': require('../../assets/guide/potato-late_blight.jpg'),
  'Potato___healthy': require('../../assets/guide/potato-healthy.jpg'),
  'Rice___Bacterial_Leaf_Blight': require('../../assets/guide/rice-bacterial_leaf_blight.jpg'),
  'Rice___Brown_Spot': require('../../assets/guide/rice-brown_spot.jpg'),
  'Rice___Leaf_Blast': require('../../assets/guide/rice-leaf_blast.jpg'),
  'Rice___Leaf_scald': require('../../assets/guide/rice-leaf_scald.jpg'),
  'Rice___Sheath_Blight': require('../../assets/guide/rice-sheath_blight.jpg'),
  'Rice___healthy': require('../../assets/guide/rice-healthy.jpg'),
  'Tomato___Bacterial_spot': require('../../assets/guide/tomato-bacterial_spot.jpg'),
  'Tomato___Early_blight': require('../../assets/guide/tomato-early_blight.jpg'),
  'Tomato___Late_blight': require('../../assets/guide/tomato-late_blight.jpg'),
  'Tomato___Leaf_Mold': require('../../assets/guide/tomato-leaf_mold.jpg'),
  'Tomato___Septoria_leaf_spot': require('../../assets/guide/tomato-septoria_leaf_spot.jpg'),
  'Tomato___Spider_mites Two-spotted_spider_mite': require('../../assets/guide/tomato-spider_mites_two-spotted_spider_mite.jpg'),
  'Tomato___Target_Spot': require('../../assets/guide/tomato-target_spot.jpg'),
  'Tomato___Tomato_Yellow_Leaf_Curl_Virus': require('../../assets/guide/tomato-tomato_yellow_leaf_curl_virus.jpg'),
  'Tomato___Tomato_mosaic_virus': require('../../assets/guide/tomato-tomato_mosaic_virus.jpg'),
  'Tomato___healthy': require('../../assets/guide/tomato-healthy.jpg'),
};

export const guideImage = (label: string): ImageSourcePropType | undefined => guideImages[label];
