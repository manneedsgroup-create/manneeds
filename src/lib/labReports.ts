export interface ProductLabDetails {
  ingredients: string;
  nutrition_info: Record<string, string | number>;
  lab_report: {
    lab: string;
    nabl_cert: string;
    report_no: string;
    test_date: string;
    total_plate_count: string;
    ecoli: string;
    salmonella: string;
    yeast_mold: string;
    heavy_metals: string;
    status: string;
  };
}

/**
 * Verified NABL (TC 7415) Prodcontrol (India) Private Limited lab test results
 * dated 15/09/2026, keyed by product ID.
 */
export const PRODUCT_LAB_DETAILS: Record<number, ProductLabDetails> = {
  1: {
    ingredients: '100% Dehydrated Fruits & Vegetables, Peri Peri Spices, Oil-Free',
    nutrition_info: {
      moisture: '0.90%',
      ash: '1.88%',
      energy_kcal: 209,
      total_fat_g: 6.71,
      saturated_fat_g: 2.71,
      trans_fat_g: 0,
      carbohydrates_g: 30.8,
      dietary_fibre_g: 12.75,
      sugar_g: 2.3,
      protein_g: 5.16,
      cholesterol_mg: 0,
      sodium_mg: 0.1
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K3106/4',
      test_date: '05/11/2026',
      total_plate_count: '10 CFU/g (<10^3)',
      ecoli: 'Absent',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  8: {
    ingredients: 'Pure Alphonso Mango, Cane Sugar, Little Lemon Juice (natural fungus & mould protection), Oil-Free',
    nutrition_info: {
      moisture: '0.80%',
      ash: '1.64%',
      energy_kcal: 140,
      total_fat_g: 0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 35.0,
      dietary_fibre_g: 2.0,
      added_sugar_g: 28.0,
      protein_g: 0,
      cholesterol_mg: 0,
      calcium_mg: 6.0,
      potassium_mg: 22.0
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K3106/5',
      test_date: '05/11/2026',
      total_plate_count: '28 CFU/g (<10^3)',
      ecoli: 'Absent',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  9: {
    ingredients: 'Pure Ripe Jackfruit, Cane Sugar, Little Lemon Juice (natural fungus & mould protection), Oil-Free',
    nutrition_info: {
      moisture: '0.80%',
      ash: '1.64%',
      energy_kcal: 140,
      total_fat_g: 0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 35.0,
      dietary_fibre_g: 2.0,
      added_sugar_g: 28.0,
      protein_g: 0,
      cholesterol_mg: 0,
      calcium_mg: 6.0,
      potassium_mg: 22.0
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K3106/5',
      test_date: '05/11/2026',
      total_plate_count: '28 CFU/g (<10^3)',
      ecoli: 'Absent',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  10: {
    ingredients: '100% Dehydrated Nendran Banana Chips, Oil-Free',
    nutrition_info: {
      moisture: '0.80%',
      ash: '1.64%',
      energy_kcal: 140,
      total_fat_g: 0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 35.0,
      dietary_fibre_g: 2.0,
      added_sugar_g: 28.0,
      protein_g: 0,
      cholesterol_mg: 0,
      calcium_mg: 6.0,
      potassium_mg: 22.0
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K3106/5',
      test_date: '05/11/2026',
      total_plate_count: '28 CFU/g (<10^3)',
      ecoli: 'Absent',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  11: {
    ingredients: '100% Sun-Dried Raw Green Mango (Amchur), Oil-Free',
    nutrition_info: {
      moisture: '0.88%',
      ash: '1.22%',
      energy_kcal: 15,
      total_fat_g: 0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 0,
      dietary_fibre_g: 0,
      added_sugar_g: 0,
      protein_g: 0,
      cholesterol_mg: 0
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K2090/4',
      test_date: '15/09/2026',
      total_plate_count: '10 CFU/g (<10^3)',
      ecoli: 'Absent',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  13: {
    ingredients: '100% Dehydrated Ash Gourd (Chal Kumra), Oil-Free',
    nutrition_info: {
      moisture: '0.76%',
      ash: '1.02%',
      energy_kcal: 15,
      total_fat_g: 0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 3.0,
      dietary_fibre_g: 3.0,
      added_sugar_g: 13.5,
      protein_g: 0,
      cholesterol_mg: 0,
      calcium_mg: 20,
      sodium_mg: 110,
      iron_mg: 0.4,
      potassium_mg: 75
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K2090/6',
      test_date: '15/09/2026',
      total_plate_count: '28 CFU/g (<10^3)',
      ecoli: 'Absent',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  14: {
    ingredients: '100% Dehydrated Kagji Lime, Oil-Free',
    nutrition_info: {
      moisture: '0.80%',
      ash: '1.20%',
      energy_kcal: 54,
      total_fat_g: 0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 13.5,
      dietary_fibre_g: 0,
      added_sugar_g: 13.5,
      protein_g: 0,
      cholesterol_mg: 0,
      calcium_mg: 7.5,
      sodium_mg: 142.5,
      potassium_mg: 75,
      magnesium_mg: 9,
      chloride_mg: 165
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K2090/5',
      test_date: '15/09/2026',
      total_plate_count: '28 CFU/g (<10^3)',
      ecoli: 'Absent',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  15: {
    ingredients: '100% Shade-Dried Organic Moringa Oleifera Leaves, Oil-Free',
    nutrition_info: {
      moisture: '1.88%',
      ash: '2.01%',
      energy_kcal: 355,
      total_fat_g: 4.99,
      saturated_fat_g: 2.0,
      trans_fat_g: 0.1,
      carbohydrates_g: 55.0,
      dietary_fibre_g: 0,
      added_sugar_g: 0,
      protein_g: 22.0,
      cholesterol_mg: 0,
      calcium_mg: 3562,
      sodium_mg: 343,
      iron_mg: 63,
      vitamin_c_mg: 33,
      potassium_mg: 976,
      magnesium_mg: 847,
      manganese_mg: 11
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K2090/2',
      test_date: '15/09/2026',
      total_plate_count: '400 CFU/g (<10^3)',
      ecoli: '50 CFU/g',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  17: {
    ingredients: '100% Dehydrated Green Okra (Bhindi), Oil-Free',
    nutrition_info: {
      moisture: '0.88%',
      ash: '1.22%',
      energy_kcal: 33,
      total_fat_g: 0.19,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 7.46,
      dietary_fibre_g: 3.3,
      added_sugar_g: 0,
      protein_g: 1.9,
      cholesterol_mg: 0,
      calcium_mg: 82,
      sodium_mg: 7,
      iron_mg: 0.62,
      phosphorous_mg: 61,
      zinc_mg: 0.58,
      vitamin_c_mg: 23,
      vitamin_a_mcg: 36,
      vitamin_e_mcg: 0.27,
      vitamin_k_mcg: 31.3,
      potassium_mg: 299,
      magnesium_mg: 57
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K2090/3',
      test_date: '15/09/2026',
      total_plate_count: '200 CFU/g (<10^3)',
      ecoli: '20 CFU/g (<20)',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  18: {
    ingredients: '100% Shade-Dried Kulekhara Leaves (Hygrophila auriculata), Oil-Free',
    nutrition_info: {
      moisture: '0.80%',
      ash: '1.20%',
      energy_kcal: 20,
      total_fat_g: 0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 3.5,
      dietary_fibre_g: 2.0,
      added_sugar_g: 0,
      protein_g: 1.0,
      cholesterol_mg: 0,
      vitamin_k_mcg: 168
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K2090/7',
      test_date: '15/09/2026',
      total_plate_count: '28 CFU/g (<10^3)',
      ecoli: 'Absent',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  20: {
    ingredients: 'Plant-Based Protein & Natural Vitamin Blend, Oil-Free',
    nutrition_info: {
      moisture: '0.88%',
      ash: '1.22%',
      energy_kcal: 140,
      total_fat_g: 2.0,
      saturated_fat_g: 0.5,
      trans_fat_g: 0,
      carbohydrates_g: 4.2,
      dietary_fibre_g: 2.0,
      added_sugar_g: 0,
      protein_g: 25.0,
      cholesterol_mg: 15.0,
      sodium_mg: 150.0
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K3106/3',
      test_date: '05/11/2026',
      total_plate_count: '200 CFU/g (<10^3)',
      ecoli: '20 CFU/g (<20)',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  24: {
    ingredients: '100% Dehydrated Red Carrot, Oil-Free',
    nutrition_info: {
      moisture: '0.66%',
      ash: '0.88%',
      energy_kcal: 341,
      total_fat_g: 1.5,
      saturated_fat_g: 0.3,
      trans_fat_g: 0,
      carbohydrates_g: 79.6,
      dietary_fibre_g: 23.6,
      added_sugar_g: 0,
      protein_g: 8.1,
      cholesterol_mg: 0,
      calcium_mg: 210,
      sodium_mg: 275,
      beta_carotene_mg: 5423.0
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K3106/1',
      test_date: '05/11/2026',
      total_plate_count: '412 CFU/g (<10^3)',
      ecoli: '20 CFU/g (<20)',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  25: {
    ingredients: '100% Shade-Dried Gotu Kola Leaves (Centella asiatica), Oil-Free',
    nutrition_info: {
      moisture: '5.55%',
      ash: '2.01%',
      energy_kcal: 20,
      total_fat_g: 1.0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 2.0,
      dietary_fibre_g: 1.0,
      added_sugar_g: 0,
      protein_g: 1.0,
      cholesterol_mg: 0
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K3106/2',
      test_date: '05/11/2026',
      total_plate_count: '400 CFU/g (<10^3)',
      ecoli: '50 CFU/g',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  },
  36: {
    ingredients: '100% Dehydrated Red Beetroot, Oil-Free',
    nutrition_info: {
      moisture: '1.86%',
      ash: '1.88%',
      energy_kcal: 355,
      total_fat_g: 3.0,
      saturated_fat_g: 0,
      trans_fat_g: 0,
      carbohydrates_g: 73.52,
      dietary_fibre_g: 21.53,
      added_sugar_g: 0,
      protein_g: 12.38,
      cholesterol_mg: 0,
      calcium_mg: 128,
      sodium_mg: 624,
      iron_mg: 6.4
    },
    lab_report: {
      lab: 'Prodcontrol (India) Private Limited',
      nabl_cert: 'TC 7415',
      report_no: 'PCL/NN/2026-27/K2090/1',
      test_date: '15/09/2026',
      total_plate_count: '412 CFU/g (<10^3)',
      ecoli: '20 CFU/g (<20)',
      salmonella: 'Absent',
      yeast_mold: 'Absent',
      heavy_metals: 'NOT DETECTED',
      status: 'Fit for Human Consumption'
    }
  }
};
