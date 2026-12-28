"""Police incident sources: name -> kind, url, date field, category field, extra"""
A="https://services%s.arcgis.com/%s/arcgis/rest/services/%s"
SRC={
"Washington":("arc","https://maps2.dcgis.dc.gov/dcgis/rest/services/FEEDS/MPD/FeatureServer/41","REPORT_DAT","OFFENSE"),
"Denver":("arc",A%(1,"zdB7qR0BtYrg0Xpl","ODC_CRIME_OFFENSES_P/FeatureServer/324"),"REPORTED_DATE","OFFENSE_TYPE_ID"),
"Detroit":("arc",A%(2,"qvkbeam7Wirps6zC","RMS_Crime_Incidents/FeatureServer/0"),"incident_occurred_at","offense_category"),
"Minneapolis":("arc",A%("","afSMGVsC7QlRK1kZ","Crime_Data/FeatureServer/0"),"Reported_Date","Offense"),
"Baltimore":("arc",A%(1,"UWYHeuuJISiGmgXx","NIBRS_GroupA_Crime_Data/FeatureServer/0"),"CrimeDateTime","Description"),
"Charlotte":("arc","https://gis.charlottenc.gov/arcgis/rest/services/CMPD/CMPDIncidents/MapServer/0","DATE_REPORTED","HIGHEST_NIBRS_DESCRIPTION"),
"Raleigh":("arc",A%("","v400IkDOw1ad7Yad","Police_Incidents/FeatureServer/0"),"reported_date","crime_description"),
"Nashville":("arc",A%(2,"HdTo6HJqh92wn4D8","Metro_Nashville_Police_Department_Incidents_view/FeatureServer/0"),"Incident_Reported","Offense_Description"),
"Las Vegas":("arc",A%("","jjSk6t82vIntwDbs","Weekly_Public_Crimes/FeatureServer/0"),"ReportedOn","Offense"),
"Sacramento":("arc",A%(5,"54falWtcpty3V47Z","Police_Crime_3Years/FeatureServer/0"),"Occurrence_Date_UTC","Offense_Category"),
"San Diego":("arc","https://webmaps.sandiego.gov/arcgis/rest/services/SDPD/SDPD_NIBRS_Crime_Offenses_Geo/FeatureServer/0","OCCURED_ON","IBR_OFFENSE_DESCRIPTION"),
"Boston":("arc",A%("","sFnw0xNflSi8J0uh","Boston_Incidents_Public_v2_view/FeatureServer/0"),"FROM_DATE","NIBRS_DESC"),
"Fort Worth":("arc","https://mapit.fortworthtexas.gov/ags/rest/services/CIVIC/Crime_Data/MapServer/0","From_Date","Offense_Desc"),
"Tucson":("arc",A%(3,"9coHY2fvuFjG9HQX","TPDOpenData_ReportedCrimes_2026/FeatureServer/0"),"OccurredDateTime","UCRSummaryDescription"),
"Memphis":("arc",A%(2,"saWmpKJIUAjyyNVc","MPD_Public_Safety_Incidents/FeatureServer/0"),"Offense_Datetime","UCR_Category"),
"Cleveland":("arc",A%(3,"dty2kHktVXHrqO8i","Crime_Incidents_P1RMS/FeatureServer/0"),"OffenseDate","UCRdesc"),
"Tampa":("arc",A%(1,"IbNXlmt2RVVRCZ6M","crimes_public_365days/FeatureServer/0"),"occurfrdate","nibrsoffense"),
"Chicago":("soda","data.cityofchicago.org/resource/ijzp-q8t2","date","fbi_code","latitude","longitude"),
"New York":("soda","data.cityofnewyork.us/resource/5uac-w243","cmplnt_fr_dt","ofns_desc","latitude","longitude"),
"San Francisco":("soda","data.sfgov.org/resource/wg3w-h783","incident_datetime","incident_subcategory","latitude","longitude"),
"Seattle":("soda","data.seattle.gov/resource/tazs-3rd5","offense_date","nibrs_offense_code_description","latitude","longitude"),
"Montgomery County, MD":("soda","data.montgomerycountymd.gov/resource/icn6-v9z3","start_date","crimename2","latitude","longitude"),
"Buffalo":("soda","data.buffalony.gov/resource/d6g9-xbgu","incident_datetime","incident_type_primary","latitude","longitude"),
"Philadelphia":("carto","incidents_part1_part2","dispatch_date","text_general_code"),
}
D0,D1="2025-12-01","2026-12-01"
