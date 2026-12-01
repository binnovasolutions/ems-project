require('dotenv').config();
const supabase = require('../src/database/supabaseClient');

(async () => {
  const { data, error } = await supabase
    .from('media')
    .select('*')
    .order('id', { ascending: false })
    .limit(20);
  if (error) { console.error('ERR', error); process.exit(1); }
  console.log(JSON.stringify(data, null, 2));
})();
