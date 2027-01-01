import { connectCua } from './cua-client.mjs'
import { minimizeFixture, selectFixture } from './fixture-helpers.mjs'
const connection = await connectCua({ stateName: 'fixture-control', clientName: 'fixture-control' })
try {
  await selectFixture(connection.client)
  const result = await minimizeFixture(connection.client)
  console.log(JSON.stringify(result.value))
} finally {
  await connection.close()
}
