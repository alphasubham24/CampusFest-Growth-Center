import pandas as pd, json, math, datetime as dt
f='/mnt/user-data/uploads/a24c07d2-Attendee_Dataset.xlsx'; x=pd.ExcelFile(f)
def iso(v, date_only=False):
    if v is None or (isinstance(v,float) and math.isnan(v)) or v is pd.NaT: return None
    if isinstance(v,(pd.Timestamp,dt.datetime)):
        if pd.isna(v): return None
        return v.strftime('%Y-%m-%d') if date_only else v.strftime('%Y-%m-%dT%H:%M:%S')+'+05:30'
    return v
def clean(v):
    if v is None: return None
    if isinstance(v,float):
        if math.isnan(v): return None
        if v.is_integer(): return int(v)
    if isinstance(v,(pd.Timestamp,dt.datetime)): return iso(v)
    if hasattr(v,'item'): v=v.item()
    return v
spec={ # sheet -> (key, columns to keep, date-only columns)
 'Event':('event',None,['history_start','history_end']),
 'Targets':('targets',None,[]),
 'Campaigns':('campaigns',None,[]),
 'Daily Marketing':('daily',['activity_id','campaign_id','owner_id','activity_date','platform','impressions','clicks','reported_reach','landing_page_sessions','registration_starts','marketing_spend_inr'],['activity_date']),
 'People':('people',['person_id','person_name','person_type','first_seen_at','first_touch_source','first_campaign_id','owner_id'],[]),
 'Interest and Engagement':('interactions',['interaction_id','person_id','campaign_id','owner_id','occurred_at','event_type','detail'],[]),
 'Registrations':('registrations',['registration_id','person_id','campaign_id','owner_id','registered_at'],[]),
 'Registration History':('registration_history',['history_id','registration_id','person_id','campaign_id','owner_id','effective_at','status'],[]),
 'Check-ins':('checkins',['event_id','person_id','registration_id','campaign_id','owner_id','occurred_at','result','verification','source'],[]),
}
out={'meta':{'source':'Attendee_Dataset.xlsx (RISA Growth APM assignment, synthetic CampusFest 2025)','note':'Raw rows kept, including import-retry duplicates; the app dedupes by stable IDs.'}}
owners={}
for s,(k,cols,donly) in spec.items():
    d=x.parse(s)
    if 'owner_id' in d.columns and 'owner_name' in d.columns:
        for a,b in d[['owner_id','owner_name']].dropna().drop_duplicates().values: owners[a]=b
    if cols: d=d[cols]
    rows=[]
    for r in d.itertuples(index=False):
        rows.append([iso(v,True) if c in donly else clean(v) for c,v in zip(d.columns,r)])
    out[k]={'cols':list(d.columns),'rows':rows}
out['owners']=owners
# detail text is mostly templated; keep it but it is the biggest field
s=json.dumps(out,separators=(',',':'),ensure_ascii=False)
open('app/data/attendee.json','w').write(s)
print(len(s)/1e6,'MB', owners)
print(out['targets']); print(out['event'])
